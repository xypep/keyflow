import { create } from 'zustand'

interface StorageStatusStore {
  /** Problems found while loading, shown until dismissed */
  loadErrors: string[]
  /** Documents that could not be saved, with the reason */
  saveErrors: Record<string, string>
  setLoadErrors: (errors: string[]) => void
  setSaveError: (name: string, error: string | null) => void
}

export const useStorageStatusStore = create<StorageStatusStore>((set) => ({
  loadErrors: [],
  saveErrors: {},
  setLoadErrors: (loadErrors) => set({ loadErrors }),
  setSaveError: (name, error) => set((state) => {
    if (!error && !(name in state.saveErrors)) return state
    const { [name]: _, ...others } = state.saveErrors
    return { saveErrors: error ? { ...others, [name]: error } : others }
  }),
}))
