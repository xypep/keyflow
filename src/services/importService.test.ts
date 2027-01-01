import JSZip from 'jszip'
import { beforeEach, describe, expect, it } from 'vitest'
import { useMacroStore, type Macro } from '../store/macroStore'
import { exportMacro } from './exportService'
import { parseKeyflowFile } from './importService'

const macro = (id: string, more: Partial<Macro> = {}): Macro => ({ id, name: id, groupId: 'g', enabled: true, triggers: [], actions: [], variables: [], ...more })
const starts = (name: string) => ({ id: `start ${name}`, type: 'trigger_macro_by_name', params: { macroName: name } })

const file = async (files: Record<string, unknown>) => {
  const zip = new JSZip()
  for (const [name, content] of Object.entries(files)) zip.file(name, typeof content === 'string' ? content : JSON.stringify(content))
  return zip.generateAsync({ type: 'blob' })
}

beforeEach(() => useMacroStore.setState({ macros: [] }))

describe('.keyflow files', () => {
  it('carry the macros that are started, and come back with new ids', async () => {
    const block = { id: 'r', type: 'repeat', params: { count: 2 }, children: [starts('B')] }
    const all = [macro('A', { actions: [block], triggers: [{ id: 't', type: 'hotkey', enabled: true, config: { key: 'F8', modifiers: [] } }] }), macro('B', { actions: [starts('C')] }), macro('C'), macro('D')]
    useMacroStore.setState({ macros: all })
    const blob = await exportMacro({ macro: all[0], includeDependencies: true, author: 'me', description: '', version: '1' })
    useMacroStore.setState({ macros: [] })

    const result = await parseKeyflowFile(blob)
    expect(result.errors).toEqual([])
    expect(result.dependencies.map((m) => m.name).sort()).toEqual(['B', 'C'])
    expect(result.macro).toMatchObject({ name: 'A', actions: [{ type: 'repeat', params: { count: 2 }, children: [{ type: 'trigger_macro_by_name' }] }], triggers: [{ type: 'hotkey' }] })
    expect(result.macro.id).not.toBe('A')
    expect(result.macro.actions[0].children![0].id).not.toBe('start B')
  })

  it.each([
    ['no macro', { 'other.json': '{}' }],
    ['no JSON', { 'macro.json': '{"name":' }],
    ['a list', { 'macro.json': [] }],
    ['no actions', { 'macro.json': { name: 'x' } }],
    ['a broken block', { 'macro.json': { name: 'x', actions: [{ type: 'repeat', params: {}, children: 'x' }] } }],
    ['an action without a type', { 'macro.json': { name: 'x', actions: [null] } }],
  ])('are refused with %s', async (_, files) => {
    const { macro: found, errors } = await parseKeyflowFile(await file(files))
    expect(found).toBeNull()
    expect(errors).toHaveLength(1)
  })

  it('lose what the pages could not show', async () => {
    const odd = { name: 'x', actions: [{ type: 'pause' }], triggers: [{ type: 'toString' }, { type: 'timer', config: 3 }, null], variables: 'x' }
    const { macro: found } = await parseKeyflowFile(await file({ 'macro.json': odd }))
    expect(found).toMatchObject({ actions: [{ type: 'pause', params: {} }], triggers: [{ type: 'timer', config: {} }], variables: [] })
  })
})
