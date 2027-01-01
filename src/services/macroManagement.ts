import { useMacroStore, type Macro } from '../store/macroStore'
import { logExecution } from './analyticsService'
import { cancelMacro, runMacro } from './macroRunner'
import { isMacroActive } from './triggerSync'

/** Macros that start each other in a circle end after this many starts. */
export const MAX_CHAIN = 20

/** How many macros started one another before this running macro */
const chainLength = new Map<string, number>()

function findByName<T extends { id: string; name: string }>(all: T[], name: string): T | undefined {
  const wanted = name.trim().toLowerCase()
  if (!wanted) return undefined
  return all.find((m) => m.name === name)
    ?? all.find((m) => m.name.trim().toLowerCase() === wanted)
    ?? all.find((m) => m.id === name)
}

/** The run that asked for this goes on, so the reason belongs in the history. */
function reportError(source: Macro | undefined, error: string) {
  console.error(`[MacroManagement] ${error}`)
  logExecution({
    macroId: source?.id ?? '',
    macroName: source?.name ?? 'Unknown macro',
    timestamp: Date.now(),
    durationMs: 0,
    status: 'error',
    triggerType: 'macro',
    error,
  })
}

function startByName(source: Macro | undefined, name: string) {
  const { macros, groups, runningMacroIds } = useMacroStore.getState()
  const target = findByName(macros, name)
  if (!target) return reportError(source, `There is no macro named "${name}"`)
  if (!isMacroActive(target, groups)) return reportError(source, `Macro "${target.name}" is disabled`)
  const length = (chainLength.get(source?.id ?? '') ?? 0) + 1
  if (length > MAX_CHAIN) {
    return reportError(source, `Stopped: macros started each other ${MAX_CHAIN} times, last "${target.name}"`)
  }
  if (runningMacroIds.includes(target.id)) {
    console.log(`[MacroManagement] Macro ${target.id} is still running, start ignored`)
    return
  }
  chainLength.set(target.id, length)
  void runMacro(target, 'macro').finally(() => chainLength.delete(target.id))
}

function setEnabledByName(source: Macro | undefined, name: string, enabled: boolean) {
  const { macros, groups, updateMacro, toggleGroupEnabled } = useMacroStore.getState()
  const macro = findByName(macros, name)
  if (macro) return updateMacro(macro.id, { enabled })
  const group = findByName(groups, name)
  if (!group) return reportError(source, `There is no macro or group named "${name}"`)
  if ((group.enabled !== false) !== enabled) toggleGroupEnabled(group.id)
}

/** Actions with which macros control other macros. Returns an unsubscribe function. */
export function setupMacroManagement(): () => void {
  return window.keyflow.engine.onEvent((event, raw) => {
    const data = (raw ?? {}) as { macro_id?: string; macroName?: string; enabled?: boolean }
    const name = data.macroName ?? ''
    const { macros, runningMacroIds } = useMacroStore.getState()
    const source = macros.find((m) => m.id === data.macro_id)
    switch (event) {
      case 'trigger_macro_request':
        return startByName(source, name)
      case 'set_macro_enabled':
        return setEnabledByName(source, name, data.enabled !== false)
      case 'cancel_macro_request': {
        const target = findByName(macros, name)
        if (!target) return reportError(source, `There is no macro named "${name}"`)
        return void cancelMacro(target.id)
      }
      case 'cancel_all_macros':
        return runningMacroIds.forEach((id) => void cancelMacro(id))
      case 'cancel_other_macros':
        return runningMacroIds.filter((id) => id !== data.macro_id).forEach((id) => void cancelMacro(id))
    }
  })
}
