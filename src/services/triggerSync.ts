import { useMacroStore, type Macro, type MacroGroup, type MacroTrigger } from '../store/macroStore'
import { triggerKey, useTriggerStatusStore } from '../store/triggerStatusStore'
import { runMacro } from './macroRunner'

/** Wait for a pause in typing before changed triggers go to the engine. */
const SYNC_DELAY_MS = 300

interface Registration {
  macro_id: string
  trigger_id: string
  type: MacroTrigger['type']
  config: Record<string, unknown>
}

/** The setting a trigger cannot work without, or null. Others are not triggers of the engine. */
const REQUIRED_CONFIG: Partial<Record<MacroTrigger['type'], string | null>> = {
  hotkey: 'key',
  typed_string: 'string',
  app_focus: 'appName',
  timer: null,
  file_watch: 'path',
  window_watch: 'titleContains',
  clipboard_changed: null,
}

export function isMacroActive(macro: Macro, groups: MacroGroup[]): boolean {
  return macro.enabled && groups.find((g) => g.id === macro.groupId)?.enabled !== false
}

/** All triggers that should be registered. Half configured ones are left out. */
export function activeTriggers(macros: Macro[], groups: MacroGroup[]): Map<string, Registration> {
  const result = new Map<string, Registration>()
  for (const macro of macros) {
    if (!isMacroActive(macro, groups)) continue
    for (const trigger of macro.triggers) {
      const required = REQUIRED_CONFIG[trigger.type]
      if (!trigger.enabled || required === undefined) continue
      if (required !== null) {
        const value = trigger.config[required]
        // The space bar is a valid hotkey, a blank text is no valid setting
        if (typeof value !== 'string' || !(trigger.type === 'hotkey' ? value : value.trim())) continue
      }
      result.set(triggerKey(macro.id, trigger.id), {
        macro_id: macro.id,
        trigger_id: trigger.id,
        type: trigger.type,
        config: trigger.config,
      })
    }
  }
  return result
}

/**
 * Keep the engine's triggers equal to those in the store, whatever changes
 * them: editing, enabling, deleting, importing, undo. Returns a stop function.
 */
export function startTriggerSync(): () => void {
  const { engine } = window.keyflow
  const registered = new Map<string, string>() // key -> signature
  let lastWanted = ''
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined

  // The engine may still know triggers of an earlier page load
  let queue: Promise<void> = engine.call('clear_triggers').then(
    () => {},
    (err) => console.error('[TriggerSync] Failed to clear triggers:', err),
  )

  const sync = async () => {
    if (stopped) return
    const { macros, groups } = useMacroStore.getState()
    const wanted = activeTriggers(useTriggerStatusStore.getState().paused ? [] : macros, groups)
    const signatures = new Map([...wanted].map(([key, r]) => [key, JSON.stringify([r.type, r.config])]))
    const summary = JSON.stringify([...signatures])
    if (summary === lastWanted) return
    lastWanted = summary

    // Remove first, so that a hotkey can move from one macro to another
    for (const [key, signature] of [...registered]) {
      if (signatures.get(key) === signature) continue
      const separator = key.lastIndexOf(':')
      try {
        await engine.call('unregister_triggers', {
          macro_id: key.slice(0, separator),
          trigger_id: key.slice(separator + 1),
        })
        registered.delete(key)
      } catch (err) {
        console.error(`[TriggerSync] Failed to unregister trigger ${key}:`, err)
      }
    }

    // Includes those that failed before, the conflict may be gone
    const errors: Record<string, string> = {}
    for (const [key, registration] of wanted) {
      const signature = signatures.get(key)!
      if (registered.get(key) === signature) continue
      try {
        await engine.call('register_trigger', { ...registration })
        registered.set(key, signature)
      } catch (err) {
        errors[key] = cleanError(err)
        console.error(`[TriggerSync] Failed to register trigger ${key}:`, err)
      }
    }
    useTriggerStatusStore.getState().setErrors(errors)
  }

  // One after the other, changes during a sync are handled by the next one
  const enqueue = () => {
    queue = queue.then(sync).catch((err) => console.error('[TriggerSync]', err))
  }

  enqueue()
  const unsubscribe = useMacroStore.subscribe((state, previous) => {
    if (state.macros === previous.macros && state.groups === previous.groups) return
    clearTimeout(timer)
    timer = setTimeout(enqueue, SYNC_DELAY_MS)
  })

  const unsubscribePause = useTriggerStatusStore.subscribe((state, previous) => {
    if (state.paused !== previous.paused) enqueue()
  })

  return () => {
    stopped = true
    clearTimeout(timer)
    unsubscribe()
    unsubscribePause()
  }
}

/** The engine puts its own prefix in front of the reason. */
function cleanError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  return message.replace(/^.*Failed to register trigger: /, '')
}

/** Run macros when their triggers fire. Returns an unsubscribe function. */
export function setupTriggerListener(): () => void {
  return window.keyflow.engine.onEvent((event, data) => {
    if (event !== 'trigger_fired') return

    const { macro_id, trigger_type } = data as { macro_id?: string; trigger_type?: string }
    const { macros, groups, runningMacroIds } = useMacroStore.getState()
    const macro = macros.find((m) => m.id === macro_id)
    if (!macro || useTriggerStatusStore.getState().paused || !isMacroActive(macro, groups)) return
    if (runningMacroIds.includes(macro.id)) {
      console.log(`[TriggerSync] Macro ${macro.id} is still running, trigger ignored`)
      return
    }

    console.log(`[TriggerSync] Trigger fired for macro ${macro.id}`)
    runMacro(macro, trigger_type ?? 'trigger').then((result) => {
      if (result.status === 'error') {
        console.error(`[TriggerSync] Triggered macro ${macro.id} failed:`, result.error)
      }
    })
  })
}
