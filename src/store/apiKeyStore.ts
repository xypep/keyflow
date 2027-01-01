import { create } from 'zustand'

export type KeyName = 'claude' | 'openai'

interface ApiKeyStore {
  /** Whether there is a key. The keys themselves stay in the engine, encrypted by Windows. */
  saved: Record<KeyName, boolean> | null
  load: () => Promise<void>
  /** An empty key deletes the old one. Throws if it cannot be saved. */
  save: (name: KeyName, key: string) => Promise<void>
}

const call = (method: string, params?: Record<string, unknown>) =>
  window.keyflow.engine.call(method, params) as Promise<Record<KeyName, boolean>>

export const useApiKeyStore = create<ApiKeyStore>((set) => ({
  saved: null,
  load: async () => {
    try {
      set({ saved: await call('api_keys') })
    } catch (err) {
      console.error('[ApiKeys] Unknown which keys are saved:', err)
    }
  },
  save: async (name, key) => set({ saved: await call('set_api_key', { name, key }) }),
}))
