import { create } from 'zustand'

export interface ClipboardEntry {
  id: string
  text: string
  timestamp: number
}

interface ClipboardStore {
  history: ClipboardEntry[]
  maxEntries: number
  addEntry: (text: string) => void
  removeEntry: (id: string) => void
  clearHistory: () => void
}

let nextClipId = 1

export const useClipboardStore = create<ClipboardStore>((set, get) => ({
  history: [],
  maxEntries: 50,

  addEntry: (text) => {
    const state = get()
    // Don't add duplicates of the most recent entry
    if (state.history.length > 0 && state.history[0].text === text) return

    const entry: ClipboardEntry = {
      id: `clip_${Date.now()}_${nextClipId++}`,
      text,
      timestamp: Date.now(),
    }

    set((s) => ({
      history: [entry, ...s.history].slice(0, s.maxEntries),
    }))
  },

  removeEntry: (id) => set((s) => ({
    history: s.history.filter((e) => e.id !== id),
  })),

  clearHistory: () => set({ history: [] }),
}))
