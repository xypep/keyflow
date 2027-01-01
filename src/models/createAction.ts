import type { MacroAction } from '../store/macroStore'
import { getActionMeta, type ActionType } from './action'

let counter = 1

export const newActionId = () => `act_${Date.now()}_${counter++}`

/** A new action with its default settings */
export function createAction(type: string): MacroAction {
  return { id: newActionId(), type, params: structuredClone(getActionMeta(type as ActionType)?.defaultParams ?? {}) }
}

/** The same action again. It and all inside of it get new ids. */
export function cloneAction(action: MacroAction): MacroAction {
  const renew = (a: MacroAction): MacroAction => ({
    ...a,
    id: newActionId(),
    children: a.children?.map(renew),
    thenActions: a.thenActions?.map(renew),
    elseActions: a.elseActions?.map(renew),
  })
  return renew(structuredClone(action))
}
