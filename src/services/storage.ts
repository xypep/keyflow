import { useStorageStatusStore } from '../store/storageStatusStore'

/**
 * The user's data. Documents are loaded once at the start and kept in memory,
 * changes go to JSON files. Snapshots are larger and only read when needed.
 */
export type DocumentName = 'macros' | 'settings' | 'history' | 'favorites'

const documents = new Map<string, unknown>()
/** Changes that are not saved yet */
const unsaved = new Map<string, unknown>()
let saving: Promise<void> | null = null

/** Load everything. Has to end before the stores are imported. */
export async function loadDocuments(): Promise<void> {
  documents.clear()
  unsaved.clear()
  if (!window.keyflow?.storage) return
  try {
    const loaded = await window.keyflow.storage.load()
    Object.entries(loaded.documents).forEach(([name, data]) => documents.set(name, data))
    useStorageStatusStore.getState().setLoadErrors(loaded.errors)
  } catch (err) {
    useStorageStatusStore.getState().setLoadErrors([`Your data could not be loaded: ${messageOf(err)}`])
  }
}

export function getDocument<T>(name: DocumentName): T | undefined {
  return documents.get(name) as T | undefined
}

export function setDocument(name: DocumentName, data: unknown): void {
  documents.set(name, data)
  save(name, data)
}

export async function readSnapshots<T>(macroId: string): Promise<T[]> {
  const name = `snapshots/${macroId}`
  if (unsaved.has(name)) return unsaved.get(name) as T[]
  const stored = window.keyflow?.storage ? await window.keyflow.storage.read(name) : documents.get(name)
  return Array.isArray(stored) ? stored : []
}

export function writeSnapshots(macroId: string, snapshots: unknown[]): void {
  const name = `snapshots/${macroId}`
  if (!window.keyflow?.storage) documents.set(name, snapshots)
  save(name, snapshots)
}

/** Try again to save everything that could not be saved. */
export function saveUnsaved(): Promise<void> {
  saving ??= writeAll()
  return saving
}

function save(name: string, data: unknown) {
  if (!window.keyflow?.storage) return
  unsaved.set(name, data)
  void saveUnsaved()
}

/** One document after the other. What changes meanwhile is saved once more. */
async function writeAll() {
  await Promise.resolve() // `saving` is set from here on
  const failed = new Set<unknown>()
  for (;;) {
    const next = [...unsaved].find(([, data]) => !failed.has(data))
    if (!next) {
      saving = null
      return
    }
    const [name, data] = next
    try {
      await window.keyflow.storage.write(name, data)
      if (unsaved.get(name) === data) unsaved.delete(name)
      useStorageStatusStore.getState().setSaveError(name, null)
    } catch (err) {
      failed.add(data)
      console.error(`[Storage] Saving ${name} failed:`, err)
      useStorageStatusStore.getState().setSaveError(name, messageOf(err))
    }
  }
}

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
