import type { ExecutionLog } from '../services/analyticsService'
import type { Macro } from '../store/macroStore'
import { triggerKey } from '../store/triggerStatusStore'
import { formatAgo } from '../utils/format'
import { flattenActions } from './actionInfo'
import { describeTrigger, TRIGGERS } from './triggerInfo'

export interface Problem {
  macro: Macro
  kind: string
  text: string
  severe: boolean
  tab: 'properties' | 'triggers'
}

/** What keeps enabled macros from working, the worst first */
export function findProblems(macros: Macro[], logs: ExecutionLog[], triggerErrors: Record<string, string>, now = Date.now()): Problem[] {
  const lastRuns = new Map(logs.map((l) => [l.macroId, l]))
  const problems = macros.filter((m) => m.enabled).flatMap((macro): Problem[] => {
    const found: Problem[] = []
    const last = lastRuns.get(macro.id)
    if (last?.status === 'error') {
      found.push({ macro, kind: 'Last run failed', text: `${formatAgo(last.timestamp, now)} · ${last.error ?? 'Unknown error'}`, severe: true, tab: 'properties' })
    }
    for (const trigger of macro.triggers.filter((t) => t.enabled)) {
      const error = triggerErrors[triggerKey(macro.id, trigger.id)]
      const { label } = TRIGGERS[trigger.type]
      if (error) found.push({ macro, kind: 'Trigger not active', text: `${label}: ${error}`, severe: true, tab: 'triggers' })
      else if (describeTrigger(trigger) === 'Not set') found.push({ macro, kind: 'Trigger not set', text: `${label}: nothing is chosen yet`, severe: false, tab: 'triggers' })
    }
    const missing = flattenActions(macro.actions).filter((a) => a.type === 'import_error').length
    if (missing) found.push({ macro, kind: 'Import', text: `${missing} actions could not be imported`, severe: false, tab: 'properties' })
    return found
  })
  return problems.sort((a, b) => Number(b.severe) - Number(a.severe))
}
