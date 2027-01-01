import { useMacroStore, type Macro } from '../store/macroStore'
import { useSettingsStore } from '../store/settingsStore'
import { logExecution, type ActionTiming } from './analyticsService'

export interface RunResult {
  status: 'success' | 'error' | 'cancelled'
  error?: string
}

type EngineEventHandler = (event: string, data: Record<string, unknown>) => void

/** The macro as the engine expects it, for normal, debug and test runs. `values` are variables of this run. */
export function buildMacroPayload(macro: Macro, values: Record<string, string> = {}): Record<string, unknown> {
  const { telegramBotToken } = useSettingsStore.getState()
  return {
    id: macro.id,
    name: macro.name,
    actions: macro.actions,
    variables: [...macro.variables.filter((v) => !(v.name in values)), ...Object.entries(values).map(([name, value]) => ({ name, value }))],
    ...(telegramBotToken ? { telegram_bot_token: telegramBotToken } : {}),
  }
}

/**
 * Run a macro and wait for its end. The engine answers the call as soon as the
 * macro has started and reports the end as `execution_complete`.
 */
export async function runMacro(
  macro: Macro,
  triggerType: string,
  onEvent?: EngineEventHandler,
  values?: Record<string, string>,
): Promise<RunResult> {
  const { engine } = window.keyflow
  const startTime = Date.now()
  const actionStart = new Map<string, number>()
  const actionTimings: ActionTiming[] = []

  let finish: (result: RunResult) => void
  const finished = new Promise<RunResult>((resolve) => { finish = resolve })

  // Subscribe first, a short macro can end before the call returns
  const unsubscribe = engine.onEvent((event, raw) => {
    const data = (raw ?? {}) as Record<string, unknown>
    // Other macros can run at the same time
    if (data.macro_id !== macro.id) return
    const actionId = data.action_id as string
    if (event === 'action_started') {
      actionStart.set(actionId, Date.now())
    } else if ((event === 'action_completed' && !data.cancelled) || event === 'action_error') {
      actionTimings.push({
        actionId,
        actionType: data.action_type as string,
        durationMs: Date.now() - (actionStart.get(actionId) ?? Date.now()),
        status: event === 'action_error' ? 'error' : 'success',
        ...(event === 'action_error' ? { error: data.error as string } : {}),
      })
    } else if (event === 'execution_complete') {
      if (data.cancelled) finish({ status: 'cancelled' })
      else if (data.success) finish({ status: 'success' })
      else finish({ status: 'error', error: String(data.error ?? 'Unknown error') })
    }
    onEvent?.(event, data)
  })

  const { setMacroRunning } = useMacroStore.getState()
  setMacroRunning(macro.id, true)
  let result: RunResult
  try {
    await engine.call('execute_macro', { macro: buildMacroPayload(macro, values) })
    result = await finished
  } catch (err) {
    result = { status: 'error', error: err instanceof Error ? err.message : String(err) }
  } finally {
    unsubscribe()
    setMacroRunning(macro.id, false)
  }

  logExecution({
    macroId: macro.id,
    macroName: macro.name,
    timestamp: startTime,
    durationMs: Date.now() - startTime,
    status: result.status,
    triggerType,
    ...(result.error ? { error: result.error } : {}),
    actionTimings,
  })
  return result
}

/** Stop a normal, debug or test run of this macro. */
export async function cancelMacro(macroId: string): Promise<void> {
  try {
    await window.keyflow.engine.call('cancel_macro', { macro_id: macroId })
  } catch (err) {
    console.error(`[MacroRunner] Failed to cancel macro ${macroId}:`, err)
  }
}
