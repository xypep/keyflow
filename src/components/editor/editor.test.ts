import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useMacroStore, type Macro, type MacroAction } from '../../store/macroStore'
import { buildGraph } from './ActionGraph'
import { editorCommands, editorKey, type EditorView } from './commands'
import { findCommands } from '../shell/CommandPalette'

const act = (id: string, type = 'comment', more: Partial<MacroAction> = {}): MacroAction => ({ id, type, params: {}, ...more })
const { getState, setState } = useMacroStore
const actions = () => getState().macros[0].actions
const ui: EditorView = { view: 'list', setView: vi.fn(), panelOpen: true, setPanelOpen: vi.fn(), pickAction: vi.fn(), exportMacro: vi.fn() }
const press = (key: string, more: KeyboardEventInit = {}, typing = false) => editorKey(new KeyboardEvent('keydown', { key, ...more }), typing, ui)

beforeEach(() => {
  const macro: Macro = { id: 'm', name: 'M', groupId: 'g', enabled: true, triggers: [], variables: [], actions: [act('a'), act('b')] }
  setState({ macros: [macro], selectedMacroId: 'm', expandedActionId: 'a', undoStack: [], redoStack: [], copiedAction: null, runningMacroIds: [] })
})

describe('editor commands', () => {
  it('adds after the selected action and selects the new one', () => {
    editorCommands.add('pause')
    expect(actions().map((a) => a.type)).toEqual(['comment', 'pause', 'comment'])
    expect(getState().expandedActionId).toBe(actions()[1].id)
  })

  it('copies, pastes, undoes and redoes with the keyboard', () => {
    press('c', { ctrlKey: true })
    press('v', { ctrlKey: true })
    expect(actions()).toHaveLength(3)
    expect(actions()[1].id).not.toBe('a')
    press('z', { ctrlKey: true })
    expect(actions().map((a) => a.id)).toEqual(['a', 'b'])
    press('y', { ctrlKey: true })
    expect(actions()).toHaveLength(3)
  })

  it('moves and deletes the selected action', () => {
    press('ArrowDown', { altKey: true })
    expect(actions().map((a) => a.id)).toEqual(['b', 'a'])
    press('Delete')
    expect(actions().map((a) => a.id)).toEqual(['b'])
  })

  it('leaves the keys of a text field alone', () => {
    expect(press('Delete', {}, true)).toBe(false)
    expect(press('z', { ctrlKey: true }, true)).toBe(false)
    expect(press('a', {}, true)).toBe(false)
    expect(actions()).toHaveLength(2)
    expect(press('2', { altKey: true }, true)).toBe(true)
    expect(ui.setView).toHaveBeenCalledWith('graph')
  })
})

describe('buildGraph', () => {
  const edges = (list: MacroAction[]) => buildGraph(list).edges.map((e) => `${e.source}>${e.target}${e.label ? `:${e.label}` : ''}`).sort()

  it('joins the branches of a condition again', () => {
    expect(edges([act('if', 'if_then_else', { thenActions: [act('x')], elseActions: [] }), act('z')]))
      .toEqual(['if>x:Then', 'if>z:Else', 'start>if', 'x>z', 'z>end'].sort())
  })

  it('connects start and end of an empty macro', () => expect(edges([])).toEqual(['start>end']))
})

describe('findCommands', () => {
  const command = (group: string, label: string, search?: string) => ({ group, label, search, icon: 'zap' as const, run: () => {} })
  const all = [command('Go', 'Open settings'), command('Go', 'Dashboard'), command('Go', 'Settings'), command('Macros', 'Morning', 'work settings')]

  it('puts names that start with the word first', () => {
    expect(findCommands(all, 'settings', 9).map((c) => c.label)).toEqual(['Settings', 'Open settings', 'Morning'])
  })

  it('needs every word, and limits each group', () => {
    expect(findCommands(all, 'open set', 9).map((c) => c.label)).toEqual(['Open settings'])
    expect(findCommands(all, '', 1).map((c) => c.label)).toEqual(['Open settings', 'Morning'])
  })
})
