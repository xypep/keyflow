import { describeTrigger, hotkeyText, TRIGGERS } from '../models/triggerInfo'
import type { MacroTrigger } from '../store/macroStore'
import { Icon, Keys } from './ui'

/** The first trigger and how many there are besides */
export function TriggerLabel({ triggers }: { triggers: MacroTrigger[] }) {
  const first = triggers.find((t) => t.enabled) ?? triggers[0]
  if (!first) return <span className="mc-trig mc-trig-none">By hand</span>
  const keys = first.type === 'hotkey' && hotkeyText(first.config)
  return (
    <span className="mc-trig">
      {keys ? <Keys keys={keys} /> : <><Icon name={TRIGGERS[first.type].icon} size={14} /><span className="t-trunc">{describeTrigger(first)}</span></>}
      {triggers.length > 1 && <span className="mc-more">+{triggers.length - 1}</span>}
    </span>
  )
}
