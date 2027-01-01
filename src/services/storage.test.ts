import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useMacroStore, persistMacroState, type Macro } from '../store/macroStore'
import { useStorageStatusStore } from '../store/storageStatusStore'
import { deleteSnapshot, getSnapshots, saveSnapshot } from './snapshotService'
import { getDocument, loadDocuments, saveUnsaved, setDocument } from './storage'

const files = new Map<string, unknown>()
let fail = ''
const write = vi.fn(async (name: string, data: unknown) => {
  await new Promise((r) => setTimeout(r, 1))
  if (fail) throw new Error(fail)
  files.set(name, JSON.parse(JSON.stringify(data)))
})

beforeEach(async () => {
  files.clear()
  write.mockClear()
  fail = ''
  useStorageStatusStore.setState({ loadErrors: [], saveErrors: {} })
  window.keyflow = { storage: {
    load: async () => ({ documents: Object.fromEntries(files), errors: ['macros.json is damaged'] }),
    read: async (name: string) => files.get(name) ?? null,
    write,
  } } as unknown as typeof window.keyflow
  await loadDocuments()
})

describe('documents', () => {
  it('are loaded with their problems', async () => {
    files.set('settings', { autoLaunch: true })
    await loadDocuments()
    expect(getDocument('settings')).toEqual({ autoLaunch: true })
    expect(getDocument('macros')).toBeUndefined()
    expect(useStorageStatusStore.getState().loadErrors).toEqual(['macros.json is damaged'])
  })

  it('are saved with the latest content', async () => {
    setDocument('favorites', ['a'])
    await Promise.resolve()
    for (const id of ['b', 'c', 'd']) setDocument('favorites', [id])
    await saveUnsaved()
    expect(files.get('favorites')).toEqual(['d'])
    expect(write.mock.calls.length).toBeLessThanOrEqual(2)
    setDocument('favorites', ['e'])
    await saveUnsaved()
    expect(files.get('favorites')).toEqual(['e'])
  })

  it('stay unsaved and visible as an error until saving works', async () => {
    fail = 'disk full'
    persistMacroState()
    setDocument('history', [])
    await saveUnsaved()
    expect(useStorageStatusStore.getState().saveErrors).toEqual({ macros: 'disk full', history: 'disk full' })
    fail = ''
    await saveUnsaved()
    expect(useStorageStatusStore.getState().saveErrors).toEqual({})
    expect(files.get('macros')).toEqual({ macros: useMacroStore.getState().macros, groups: useMacroStore.getState().groups })
  })
})

it('keeps snapshots apart from the macros, newest first and without repeats', async () => {
  const macro = { id: 'm', name: 'M', actions: [] } as unknown as Macro
  await saveSnapshot(macro)
  await saveSnapshot(macro)
  await Promise.all(Array.from({ length: 60 }, (_, i) => saveSnapshot({ ...macro, name: `M${i}` })))
  await saveUnsaved()
  const snapshots = await getSnapshots('m')
  expect(snapshots).toHaveLength(50)
  expect(snapshots[0].data.name).toBe('M59')
  expect([...files.keys()]).toEqual(['snapshots/m'])
  expect(await deleteSnapshot('m', snapshots[0].id)).toHaveLength(49)
  expect(await getSnapshots('other')).toEqual([])
})
