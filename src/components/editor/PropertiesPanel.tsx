import { useMemo } from 'react'
import { CATEGORY_LABELS, actionCategory, actionName, flattenActions, lanesOf } from '../../models/actionInfo'
import { useAnalyticsStore } from '../../store/analyticsStore'
import { useMacroStore, type Macro } from '../../store/macroStore'
import { getSuccessRate } from '../../services/analyticsService'
import { formatAgo } from '../../utils/format'
import { ActionConfig } from '../actions/ActionConfig'
import { Button, CategoryIcon, Icon, Select, Switch } from '../ui'

export function PropertiesPanel({ macro }: { macro: Macro }) {
  const selectedId = useMacroStore((s) => s.expandedActionId)
  const { removeAction, duplicateAction } = useMacroStore.getState()
  const all = useMemo(() => flattenActions(macro.actions), [macro.actions])
  const index = all.findIndex((a) => a.id === selectedId)
  const action = all[index]
  if (!action) return <MacroProperties macro={macro} />
  const category = actionCategory(action.type)
  return (
    <div className="pn-col" key={action.id}>
      <div className="pp-head" data-cat={category}>
        <CategoryIcon category={category} size="lg" />
        <div className="pp-t">
          <b className="t-trunc">{actionName(action.type)}</b>
          <span className="pp-sub"><span className="cat-chip" data-cat={category}>{CATEGORY_LABELS[category]}</span><span className="t-num">Step {index + 1}</span></span>
        </div>
      </div>
      <div className="pp-sec">
        <span className="pp-label">Options</span>
        <ActionConfig action={action} macroId={macro.id} className="pp-config" />
      </div>
      {lanesOf(action.type).length > 0 && (
        <div className="pp-sec">
          <span className="pp-label">Inside</span>
          <div className="pp-slots">
            {lanesOf(action.type).map(([slot, label]) => (
              <div key={slot} className="pp-slot"><span className="pp-slot-l">{label}</span><span className="t-num">{action[slot]?.length ?? 0} actions</span></div>
            ))}
          </div>
        </div>
      )}
      <div className="pp-foot">
        <span className="grow" />
        <Button size="sm" icon="copy" tip="Duplicate" tipKeys="Ctrl+D" onClick={() => duplicateAction(macro.id, action.id)} />
        <Button size="sm" variant="danger" icon="trash" tip="Delete" tipKeys="Del" onClick={() => removeAction(macro.id, action.id)} />
      </div>
    </div>
  )
}

function MacroProperties({ macro }: { macro: Macro }) {
  const groups = useMacroStore((s) => s.groups)
  const { updateMacro, moveMacroToGroup } = useMacroStore.getState()
  const logs = useAnalyticsStore((s) => s.logs)
  const runs = useMemo(() => logs.filter((l) => l.macroId === macro.id), [logs, macro.id])
  const rate = getSuccessRate(runs)
  const last = runs[runs.length - 1]
  return (
    <div className="pn-col">
      <div className="pp-head">
        <span className="pp-mark"><Icon name="zap" /></span>
        <div className="pp-t"><b>Macro</b><span>Select an action to edit it</span></div>
      </div>
      <div className="pp-sec">
        <label className="pp-f">
          <span className="pp-flabel">Name</span>
          <input className="input input-sm pp-name" spellCheck={false} value={macro.name} onChange={(e) => updateMacro(macro.id, { name: e.target.value })} />
        </label>
        <div className="pp-f">
          <span className="pp-flabel">Group</span>
          <Select label="Group" size="sm" value={macro.groupId} options={groups.map((g) => ({ value: g.id, label: g.name }))} onChange={(id) => moveMacroToGroup(macro.id, id)} />
        </div>
        <div className="pp-switches">
          <Switch size="sm" showLabel label="Enabled" checked={macro.enabled} onChange={(enabled) => updateMacro(macro.id, { enabled })} />
          <Switch size="sm" showLabel label="Pinned in the library" checked={!!macro.pinned} onChange={(pinned) => updateMacro(macro.id, { pinned })} />
        </div>
      </div>
      <div className="pp-sec">
        <span className="pp-label">Runs</span>
        <div className="pp-stats">
          <div className="pp-stat"><span className="pp-stat-k">Runs</span><span className="pp-stat-v t-num">{runs.length}</span></div>
          <div className="pp-stat"><span className="pp-stat-k">Success</span><span className="pp-stat-v t-num">{rate === null ? '–' : `${Math.round(rate)}%`}</span></div>
        </div>
        {last && <p className="pp-hint">Last run {formatAgo(last.timestamp)}</p>}
      </div>
    </div>
  )
}
