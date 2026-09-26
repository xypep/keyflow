import { useMacroStore, Macro, MacroTrigger } from '../store/macroStore'

// Track which triggers are currently registered with the engine
const registeredTriggers = new Map<string, string[]>() // macroId -> triggerIds

/**
 * Register all triggers for a macro with the Rust engine
 */
export async function registerMacroTriggers(macro: Macro): Promise<void> {
  // First unregister any existing triggers for this macro
  await unregisterMacroTriggers(macro.id)

  if (!macro.enabled) return

  const triggerIds: string[] = []

  for (const trigger of macro.triggers) {
    if (!trigger.enabled) continue
    // script and execute_macro are handled on the Electron side
    if (trigger.type === 'script' || trigger.type === 'execute_macro') continue

    try {
      await window.keyflow.engine.call('register_trigger', {
        macro_id: macro.id,
        trigger_id: trigger.id,
        type: trigger.type,
        config: trigger.config,
      })
      triggerIds.push(trigger.id)
    } catch (err) {
      console.error(`[TriggerSync] Failed to register trigger ${trigger.id}:`, err)
    }
  }

  registeredTriggers.set(macro.id, triggerIds)
}

/**
 * Unregister all triggers for a macro from the Rust engine
 */
export async function unregisterMacroTriggers(macroId: string): Promise<void> {
  if (!registeredTriggers.has(macroId)) return

  try {
    await window.keyflow.engine.call('unregister_triggers', { macro_id: macroId })
  } catch (err) {
    console.error(`[TriggerSync] Failed to unregister triggers for ${macroId}:`, err)
  }

  registeredTriggers.delete(macroId)
}

/**
 * Sync all macros' triggers with the engine. Call this on app startup.
 */
export async function syncAllTriggers(): Promise<void> {
  const macros = useMacroStore.getState().macros

  for (const macro of macros) {
    await registerMacroTriggers(macro)
  }

  console.log(`[TriggerSync] Synced triggers for ${macros.length} macros`)
}

/**
 * Set up trigger_fired event listener that auto-executes macros
 */
export function setupTriggerListener(): () => void {
  const unsubscribe = window.keyflow.engine.onEvent((event: string, data: unknown) => {
    if (event !== 'trigger_fired') return

    const d = data as Record<string, unknown>
    const macroId = d.macro_id as string
    if (!macroId) return

    console.log(`[TriggerSync] Trigger fired for macro ${macroId}`)

    // Find and execute the macro
    const state = useMacroStore.getState()
    const macro = state.macros.find((m) => m.id === macroId)
    if (!macro || !macro.enabled) return

    // Execute via the engine
    window.keyflow.engine.call('execute_macro', {
      macro: {
        id: macro.id,
        name: macro.name,
        actions: macro.actions,
        variables: macro.variables,
      },
    }).catch((err) => {
      console.error(`[TriggerSync] Failed to execute triggered macro ${macroId}:`, err)
    })
  })

  return unsubscribe
}
