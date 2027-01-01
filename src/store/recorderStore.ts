import { create } from 'zustand'
import { startRecording, stopRecording } from '../services/recordingService'
import { useMacroStore, type MacroAction } from './macroStore'

interface RecorderStore {
  state: 'idle' | 'recording' | 'review'
  startedAt: number
  durationMs: number
  /** What was recorded, until it is saved or discarded */
  actions: MacroAction[]
  error: string | null
  start: () => Promise<void>
  stop: () => Promise<void>
  toggle: () => void
  removeAction: (id: string) => void
  discard: () => void
  /** Returns the id of the new macro */
  save: (name: string, groupId: string) => string
}

/** A recording goes on when another page is opened. */
export const useRecorderStore = create<RecorderStore>((set, get) => ({
  state: 'idle',
  startedAt: 0,
  durationMs: 0,
  actions: [],
  error: null,

  start: async () => {
    if (get().state === 'recording') return
    try {
      await startRecording()
      set({ state: 'recording', startedAt: Date.now(), actions: [], error: null })
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) })
    }
  },

  stop: async () => {
    if (get().state !== 'recording') return
    const durationMs = Date.now() - get().startedAt
    try {
      const actions = await stopRecording()
      set({ state: actions.length ? 'review' : 'idle', actions, durationMs, error: actions.length ? null : 'Nothing was recorded' })
    } catch (err) {
      set({ state: 'idle', error: err instanceof Error ? err.message : String(err) })
    }
  },

  toggle: () => void (get().state === 'recording' ? get().stop() : get().start()),

  removeAction: (id) => set((s) => ({ actions: s.actions.filter((a) => a.id !== id) })),

  discard: () => set({ state: 'idle', actions: [], error: null }),

  save: (name, groupId) => {
    const { addMacro, updateMacro } = useMacroStore.getState()
    addMacro(groupId)
    const id = useMacroStore.getState().selectedMacroId!
    updateMacro(id, { name, actions: get().actions })
    get().discard()
    return id
  },
}))
