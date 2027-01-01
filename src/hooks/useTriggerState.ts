import { useMemo } from 'react'
import { activeTriggers } from '../services/triggerSync'
import { useMacroStore, type Macro } from '../store/macroStore'
import { triggerKey, useTriggerStatusStore } from '../store/triggerStatusStore'
import { plural } from '../utils/format'

/** The triggers the engine is waiting for, by `triggerKey` */
export function useArmedTriggers() {
  const macros = useMacroStore((s) => s.macros)
  const groups = useMacroStore((s) => s.groups)
  const { errors, paused } = useTriggerStatusStore()
  return useMemo(() => {
    const armed = activeTriggers(paused ? [] : macros, groups)
    for (const key of Object.keys(errors)) armed.delete(key)
    return armed
  }, [macros, groups, errors, paused])
}

/** Whether the triggers of a macro are active, in a few words */
export function useTriggerState(macro: Macro): { tone: 'success' | 'warning' | 'off'; title: string } {
  const { errors, paused } = useTriggerStatusStore()
  const armed = useArmedTriggers()
  const groupOff = useMacroStore((s) => s.groups.find((g) => g.id === macro.groupId)?.enabled === false)
  if (!macro.enabled) return { tone: 'off', title: 'Disabled' }
  if (groupOff) return { tone: 'off', title: 'Group disabled' }
  const failed = macro.triggers.filter((t) => errors[triggerKey(macro.id, t.id)]).length
  if (failed) return { tone: 'warning', title: `${plural(failed, 'trigger')} not active` }
  if (paused) return { tone: 'warning', title: 'Triggers paused' }
  const active = macro.triggers.filter((t) => armed.has(triggerKey(macro.id, t.id))).length
  return active ? { tone: 'success', title: `${plural(active, 'trigger')} active` } : { tone: 'off', title: 'Starts only by hand' }
}

interface EngineState {
  tone: 'ok' | 'running' | 'paused' | 'offline'
  title: string
}

/** The state of the engine in a few words, for the title bar and the sidebar */
export function useEngineState(connected: boolean): EngineState {
  const running = useMacroStore((s) => s.runningMacroIds)
  const macros = useMacroStore((s) => s.macros)
  const paused = useTriggerStatusStore((s) => s.paused)
  if (!connected) return { tone: 'offline', title: 'Engine offline' }
  if (running.length > 1) return { tone: 'running', title: `${running.length} macros running` }
  if (running.length === 1) return { tone: 'running', title: `Running “${macros.find((m) => m.id === running[0])?.name ?? 'macro'}”` }
  return paused ? { tone: 'paused', title: 'Triggers paused' } : { tone: 'ok', title: 'Engine connected' }
}
