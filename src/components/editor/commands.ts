import { createAction } from '../../models/createAction'
import { deleteMacroAfterAsking, newMacro, startDebug, startTest, toggleRun } from '../../services/runtime'
import { saveSnapshot } from '../../services/snapshotService'
import { useDebugStore } from '../../store/debugStore'
import { findActionDeep, useMacroStore, type Macro, type MacroAction } from '../../store/macroStore'
import { useUiStore } from '../../store/uiStore'
import { toast, type MenuItem } from '../ui'

/** What the menus, the toolbars and the keyboard of the editor do */

const store = () => useMacroStore.getState()
const current = () => store().selectedMacro()

function selection(): { macro: Macro; action: MacroAction; index: number; siblings: MacroAction[]; containerId: string; slot: NonNullable<ReturnType<typeof findActionDeep>>['location']['slot'] } | null {
  const macro = current()
  const id = store().expandedActionId
  const found = macro && id ? findActionDeep(macro.actions, id) : null
  if (!macro || !found) return null
  const { containerId, slot, index } = found.location
  const parent = containerId === 'root' ? null : findActionDeep(macro.actions, containerId)?.action
  const siblings = parent && slot !== 'actions' ? parent[slot] ?? [] : macro.actions
  return { macro, action: found.action, index, siblings, containerId, slot }
}

export const editorCommands = {
  undo: () => store().undo(),
  redo: () => store().redo(),
  copy: () => { const s = selection(); if (s) store().copyAction(s.action) },
  paste: () => { const macro = current(); if (macro) store().pasteAction(macro.id, store().expandedActionId) },
  duplicate: () => { const s = selection(); if (s) store().duplicateAction(s.macro.id, s.action.id) },
  remove: () => { const s = selection(); if (s) store().removeAction(s.macro.id, s.action.id) },
  deselect: () => store().setExpandedAction(null),
  /** Add below the selected action, otherwise at the end */
  add: (type: string) => {
    const macro = current()
    if (!macro) return
    const action = createAction(type)
    store().insertAction(macro.id, action, store().expandedActionId)
    store().setExpandedAction(action.id)
  },
  canMove: (by: 1 | -1) => { const s = selection(); return !!s && s.index + by >= 0 && s.index + by < s.siblings.length },
  move: (by: 1 | -1) => {
    const s = selection()
    if (s && editorCommands.canMove(by)) store().moveActionDeep(s.macro.id, s.action.id, s.containerId, s.slot, s.index + by)
  },
  run: () => { const macro = current(); if (macro) void toggleRun(macro) },
  debug: () => {
    const macro = current()
    const { active, continueExecution } = useDebugStore.getState()
    if (active) void continueExecution()
    else if (macro) void startDebug(macro)
  },
  step: () => { const { active, step } = useDebugStore.getState(); if (active) void step() },
  stop: () => {
    const macro = current()
    const { active, stopExecution } = useDebugStore.getState()
    if (active) void stopExecution()
    else if (macro && store().runningMacroIds.includes(macro.id)) void toggleRun(macro)
  },
  snapshot: () => {
    const macro = current()
    if (!macro) return
    saveSnapshot(macro, 'Saved by hand')
      .then(() => toast('Version saved', { type: 'success', action: { label: 'History', onClick: () => useUiStore.setState({ editorTab: 'history' }) } }))
      .catch((err) => toast('The version could not be saved', { type: 'error', description: String(err) }))
  },
}

export interface EditorView {
  view: 'list' | 'graph'
  setView: (view: 'list' | 'graph') => void
  panelOpen: boolean
  setPanelOpen: (open: boolean) => void
  pickAction: () => void
  exportMacro: () => void
}

export type EditorMenu = 'File' | 'Edit' | 'Action' | 'Run' | 'View'
export const EDITOR_MENUS: EditorMenu[] = ['File', 'Edit', 'Action', 'Run', 'View']

export function editorMenu(menu: EditorMenu, macro: Macro, ui: EditorView): MenuItem[] {
  const { undoStack, redoStack, copiedAction, runningMacroIds } = store()
  const selected = !!selection()
  const debugging = useDebugStore.getState().active
  const running = runningMacroIds.includes(macro.id)
  switch (menu) {
    case 'File': return [
      { label: 'New macro', icon: 'plus', keys: 'Ctrl+N', onSelect: () => newMacro(macro.groupId) },
      { label: 'Duplicate macro', icon: 'copy', onSelect: () => store().duplicateMacro(macro.id) },
      { separator: true },
      { label: 'Export…', icon: 'download', keys: 'Ctrl+E', onSelect: ui.exportMacro },
      { label: 'Save this version', icon: 'history', keys: 'Ctrl+S', onSelect: editorCommands.snapshot },
      { separator: true },
      { label: 'Delete macro', icon: 'trash', danger: true, onSelect: () => void deleteMacroAfterAsking(macro) },
    ]
    case 'Edit': return [
      { label: 'Undo', icon: 'undo', keys: 'Ctrl+Z', disabled: !undoStack.length, onSelect: editorCommands.undo },
      { label: 'Redo', icon: 'redo', keys: 'Ctrl+Y', disabled: !redoStack.length, onSelect: editorCommands.redo },
      { separator: true },
      { label: 'Copy action', icon: 'copy', keys: 'Ctrl+C', disabled: !selected, onSelect: editorCommands.copy },
      { label: 'Paste action', icon: 'clipboard', keys: 'Ctrl+V', disabled: !copiedAction, onSelect: editorCommands.paste },
      { separator: true },
      { label: 'Clear selection', icon: 'x', keys: 'Esc', disabled: !selected, onSelect: editorCommands.deselect },
    ]
    case 'Action': return [
      { label: 'Add action…', icon: 'plus', keys: 'A', onSelect: ui.pickAction },
      { label: 'Duplicate', icon: 'copy', keys: 'Ctrl+D', disabled: !selected, onSelect: editorCommands.duplicate },
      { separator: true },
      { label: 'Move up', icon: 'arrow-up', keys: 'Alt+Up', disabled: !editorCommands.canMove(-1), onSelect: () => editorCommands.move(-1) },
      { label: 'Move down', icon: 'arrow-down', keys: 'Alt+Down', disabled: !editorCommands.canMove(1), onSelect: () => editorCommands.move(1) },
      { separator: true },
      { label: 'Delete', icon: 'trash', keys: 'Del', danger: true, disabled: !selected, onSelect: editorCommands.remove },
    ]
    case 'Run': return [
      { label: running ? 'Stop run' : 'Run', icon: running ? 'stop' : 'play', keys: 'Ctrl+Enter', onSelect: editorCommands.run },
      { label: 'Test', icon: 'flask', onSelect: () => { useUiStore.getState().go('test'); void startTest(macro) } },
      { separator: true },
      { label: debugging ? 'Continue' : 'Debug', icon: debugging ? 'skip-forward' : 'bug', keys: 'F5', onSelect: editorCommands.debug },
      { label: 'Step', icon: 'step-over', keys: 'F10', disabled: !debugging, onSelect: editorCommands.step },
      { label: 'Stop', icon: 'stop', keys: 'Shift+F5', disabled: !debugging && !running, onSelect: editorCommands.stop },
    ]
    case 'View': return [
      { label: 'List', icon: 'list', keys: 'Alt+1', checked: ui.view === 'list', onSelect: () => ui.setView('list') },
      { label: 'Graph', icon: 'workflow', keys: 'Alt+2', checked: ui.view === 'graph', onSelect: () => ui.setView('graph') },
      { separator: true },
      { label: ui.panelOpen ? 'Hide panel' : 'Show panel', icon: 'sidebar-open', keys: 'Ctrl+.', onSelect: () => ui.setPanelOpen(!ui.panelOpen) },
    ]
  }
}

/** Returns whether the key belongs to the editor. `typing`: a text field has the focus. */
export function editorKey(e: KeyboardEvent, typing: boolean, ui: EditorView): boolean {
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
  const combination = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', key].filter(Boolean).join('+')
  const anywhere: Record<string, () => void> = {
    'Ctrl+Enter': editorCommands.run,
    F5: editorCommands.debug,
    F10: editorCommands.step,
    'Shift+F5': editorCommands.stop,
    'Ctrl+s': editorCommands.snapshot,
    'Ctrl+e': ui.exportMacro,
    'Ctrl+.': () => ui.setPanelOpen(!ui.panelOpen),
    'Alt+1': () => ui.setView('list'),
    'Alt+2': () => ui.setView('graph'),
  }
  const outsideOfText: Record<string, () => void> = {
    'Ctrl+z': editorCommands.undo,
    'Ctrl+y': editorCommands.redo,
    'Ctrl+Shift+z': editorCommands.redo,
    'Ctrl+c': editorCommands.copy,
    'Ctrl+v': editorCommands.paste,
    'Ctrl+d': editorCommands.duplicate,
    'Alt+ArrowUp': () => editorCommands.move(-1),
    'Alt+ArrowDown': () => editorCommands.move(1),
    'Alt+ArrowLeft': () => store().navigateBack(),
    'Alt+ArrowRight': () => store().navigateForward(),
    Delete: editorCommands.remove,
    Backspace: editorCommands.remove,
    Escape: editorCommands.deselect,
    a: ui.pickAction,
  }
  // Copying selected text stays what it is
  if (combination === 'Ctrl+c' && window.getSelection()?.toString()) return false
  const run = anywhere[combination] ?? (typing ? undefined : outsideOfText[combination])
  run?.()
  return !!run
}
