import { create } from 'zustand'

interface TriggerStatusStore {
  /** Why the engine refused a trigger, by `triggerKey` */
  errors: Record<string, string>
  setErrors: (errors: Record<string, string>) => void
}

export const useTriggerStatusStore = create<TriggerStatusStore>((set) => ({
  errors: {},
  setErrors: (errors) => set({ errors }),
}))

/** Copies of a macro keep the trigger ids, so the macro id is part of the key. */
export function triggerKey(macroId: string, triggerId: string): string {
  return `${macroId}:${triggerId}`
}
