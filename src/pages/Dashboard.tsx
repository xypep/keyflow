import { useEffect, useMemo, useState } from 'react'
import { TriggerLabel } from '../components/TriggerLabel'
import { Button, CategoryIcon, Empty, Icon, PageHead, Switch, Tactile, type IconName } from '../components/ui'
import { useArmedTriggers } from '../hooks/useTriggerState'
import { actionCategory, actionName, flattenActions } from '../models/actionInfo'
import { findProblems } from '../models/health'
import { getSuccessRate } from '../services/analyticsService'
import { newMacro, openMacro, toggleRun } from '../services/runtime'
import { useAnalyticsStore } from '../store/analyticsStore'
import { useMacroStore, type Macro } from '../store/macroStore'
import { useRecorderStore } from '../store/recorderStore'
import { triggerKey, useTriggerStatusStore } from '../store/triggerStatusStore'
import { useUiStore } from '../store/uiStore'
import { dayKey, formatAgo, formatDuration, plural } from '../utils/format'

const DAY = 86_400_000

/** The time, renewed every minute, so that "4 min ago" stays true */
function useNow() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

export function Dashboard() {
  const go = useUiStore((s) => s.go)
  const now = useNow()
  const hour = new Date(now).getHours()
  const greeting = hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const today = new Date(now).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
  return (
    <div className="scr-dashboard page">
      <PageHead title="Dashboard" sub={`${greeting} · ${today}`}>
        <Button variant="ghost" icon="chart" tip="Usage, log and profiler" onClick={() => go('insights')}>Insights</Button>
        <Tactile size="sm" icon="plus" tip="New macro" tipKeys="Ctrl+N" onClick={() => newMacro()}>New macro</Tactile>
      </PageHead>
      <div className="page-body scroll">
        <div className="db-wrap">
          <div className="db-row"><div className="db-w"><div className="db-w-body"><Numbers now={now} /></div></div></div>
          <div className="db-row"><div className="db-w"><div className="db-w-body"><Pinned now={now} /></div></div></div>
          <div className="db-row is-pair">
            <div className="db-w"><div className="db-w-body"><Status /></div></div>
            <div className="db-w"><div className="db-w-body"><Health now={now} /></div></div>
          </div>
        </div>
      </div>
    </div>
  )
}

interface Delta { text: string; tone: 'up' | 'down' | 'flat' }

function Numbers({ now }: { now: number }) {
  const logs = useAnalyticsStore((s) => s.logs)
  const today = logs.filter((l) => dayKey(l.timestamp) === dayKey(now))
  const yesterday = logs.filter((l) => dayKey(l.timestamp) === dayKey(now - DAY)).length
  const week = logs.filter((l) => l.timestamp > now - 7 * DAY)
  const rate = getSuccessRate(week)
  const average = week.length ? week.reduce((sum, l) => sum + l.durationMs, 0) / week.length : null
  const change = today.length - yesterday
  const runs: Delta = { text: change === 0 ? 'same as yesterday' : `${change > 0 ? '+' : '−'}${Math.abs(change)} vs yesterday`, tone: change > 0 ? 'up' : 'flat' }
  const failed = week.filter((l) => l.status === 'error').length
  const [time, unit] = average === null ? ['–', ''] : formatDuration(average).split(/ (.*)/)
  return (
    <section className="db-kpis" style={{ '--n': 3 } as React.CSSProperties} aria-label="Numbers">
      <Number icon="play" label="Runs today" value={String(today.length)} delta={runs} />
      <Number icon="check-circle" label="Success rate · 7 days" value={rate === null ? '–' : String(+rate.toFixed(1))} unit={rate === null ? '' : '%'} delta={rate === null ? undefined : { text: failed ? `${failed} failed` : 'none failed', tone: failed ? 'down' : 'flat' }} />
      <Number icon="timer" label="Average run · 7 days" value={time} unit={unit} delta={week.length ? { text: plural(week.length, 'run'), tone: 'flat' } : undefined} />
    </section>
  )
}

function Number({ icon, label, value, unit, delta }: { icon: IconName; label: string; value: string; unit?: string; delta?: Delta }) {
  return (
    <div className="card card-solo db-kpi">
      <div className="db-kpi-label"><Icon name={icon} size={14} /><span>{label}</span></div>
      <div className="db-kpi-row">
        <span className="db-kpi-value">{value}{unit && <span className="db-kpi-unit">{unit}</span>}</span>
        {delta && <span className={`db-kpi-delta ${delta.tone}`}>{delta.tone !== 'flat' && <Icon name={delta.tone === 'up' ? 'arrow-up' : 'arrow-down'} size={12} />}{delta.text}</span>}
      </div>
    </div>
  )
}

function Pinned({ now }: { now: number }) {
  const macros = useMacroStore((s) => s.macros)
  const go = useUiStore((s) => s.go)
  const pinned = macros.filter((m) => m.pinned)
  return (
    <section className="panel db-pinned" aria-labelledby="db-pin-t">
      <div className="panel-head">
        <h2 id="db-pin-t" className="panel-title"><Icon name="pin" />Pinned macros</h2>
        <div className="panel-actions"><button type="button" className="db-link" onClick={() => go('macros')}>All macros<Icon name="arrow-right" size={12} /></button></div>
      </div>
      {pinned.length > 0
        ? <div className="db-pins">{pinned.map((m) => <PinnedMacro key={m.id} macro={m} now={now} />)}</div>
        : (
          <div className="db-pins is-empty">
            <div className="card db-pins-empty">
              <Empty icon="star" title="Nothing pinned yet" actions={<Button size="sm" onClick={() => go('macros')}>Show all macros</Button>}>Mark a macro with the star to start it from here.</Empty>
            </div>
          </div>
        )}
    </section>
  )
}

function PinnedMacro({ macro, now }: { macro: Macro; now: number }) {
  const running = useMacroStore((s) => s.runningMacroIds.includes(macro.id))
  const group = useMacroStore((s) => s.groups.find((g) => g.id === macro.groupId)?.name)
  const last = useAnalyticsStore((s) => s.logs.findLast((l) => l.macroId === macro.id))
  const statuses = useMacroStore((s) => s.actionStatuses)
  const actions = useMemo(() => flattenActions(macro.actions), [macro.actions])
  const current = actions.findIndex((a) => statuses[a.id] === 'running')
  return (
    <article className={`card db-pin ${running ? 'is-running' : ''}`} aria-busy={running}>
      <div className="db-pin-top">
        <CategoryIcon size="sm" category={actionCategory(macro.actions[0]?.type ?? '')} />
        <button type="button" className="db-pin-name" onClick={() => openMacro(macro.id)}>{macro.name}</button>
        <button type="button" className="db-play" aria-label={running ? `Stop ${macro.name}` : `Run ${macro.name}`} data-tip={running ? 'Stop' : 'Run now'} onClick={() => void toggleRun(macro)}>
          <Icon name={running ? 'stop' : 'play-solid'} size={14} />
        </button>
      </div>
      <div className="db-pin-mid">
        <span className="db-pin-trig"><TriggerLabel triggers={macro.triggers} /></span>
        <span className="db-pin-group t-trunc">{group}</span>
      </div>
      {running ? (
        <div className="db-pin-meta" role="status">
          <span className="dot dot-accent dot-pulse" />
          <span className="t-trunc">{current >= 0 ? actionName(actions[current].type) : 'Running…'}</span>
          {current >= 0 && <span className="db-pin-count t-num">{current + 1}/{actions.length}</span>}
        </div>
      ) : (
        <div className="db-pin-meta">
          <span className={`dot ${last?.status === 'success' ? 'dot-success' : last?.status === 'error' ? 'dot-danger' : ''}`} />
          <span>{last ? `Last run ${formatAgo(last.timestamp, now)}` : 'Never run'}</span>
        </div>
      )}
    </article>
  )
}

function Status() {
  const { engine, emergencyKey, go } = useUiStore()
  const armed = useArmedTriggers()
  const macros = useMacroStore((s) => s.macros)
  const running = useMacroStore((s) => s.runningMacroIds)
  const paused = useTriggerStatusStore((s) => s.paused)
  const recording = useRecorderStore((s) => s.state === 'recording')
  const types = macros.flatMap((m) => m.triggers.filter((t) => armed.has(triggerKey(m.id, t.id))).map((t) => t.type))
  const count = (type: string) => types.filter((t) => t === type).length
  const others = types.length - count('hotkey') - count('timer')
  const parts = [count('hotkey') && plural(count('hotkey'), 'hotkey'), count('timer') && plural(count('timer'), 'timer'), others && `${others} other`].filter(Boolean)
  const connected = engine === 'connected'
  return (
    <section className="panel db-status" aria-labelledby="db-st-t">
      <div className="panel-head"><h2 id="db-st-t" className="panel-title"><Icon name="activity" />Status</h2></div>
      <div className="card">
        <div className="db-status-list" role="list">
          <StatusRow icon="cpu" tone={connected ? 'ok' : 'danger'} title="Engine" badge={connected ? 'Connected' : engine === 'starting' ? 'Starting' : 'Offline'} sub={running.length ? `${plural(running.length, 'macro')} running` : `KeyFlow ${__APP_VERSION__} · nothing is running`} />
          <StatusRow icon="zap" tone={paused ? 'warn' : 'ok'} title={paused ? 'Triggers paused' : `${plural(armed.size, 'trigger')} armed`} sub={paused ? 'No macro starts by itself' : parts.join(' · ') || 'No macro waits for a trigger'}>
            <label className="db-strail db-arm">
              <span className="t-xs t-muted">{paused ? 'Paused' : 'Armed'}</span>
              <Switch label="Triggers armed" checked={!paused} onChange={(on) => useTriggerStatusStore.setState({ paused: !on })} />
            </label>
          </StatusRow>
          <StatusRow icon="record" tone={recording ? 'danger' : 'ok'} title="Recorder" sub={recording ? 'Records keys and clicks now' : 'Ready · press F9'}>
            <Button className="db-strail" size="sm" onClick={() => go('recorder')}>Open</Button>
          </StatusRow>
          <StatusRow icon="stop" tone={emergencyKey ? 'ok' : 'warn'} title="Emergency stop" sub={emergencyKey ? `${emergencyKey} stops all macros at once` : 'Not available'} />
        </div>
      </div>
    </section>
  )
}

function StatusRow({ icon, tone, title, badge, sub, children }: { icon: IconName; tone: 'ok' | 'warn' | 'danger'; title: string; badge?: string; sub: string; children?: React.ReactNode }) {
  return (
    <div className="db-srow" role="listitem">
      <span className={`db-sicon is-${tone}`}><Icon name={icon} /></span>
      <div className="db-srow-text">
        <div className="db-srow-title">{title}{badge && <span className={`badge ${tone === 'ok' ? 'badge-success' : 'badge-danger'}`}>{badge}</span>}</div>
        <div className="db-srow-sub">{sub}</div>
      </div>
      {children}
    </div>
  )
}

function Health({ now }: { now: number }) {
  const macros = useMacroStore((s) => s.macros)
  const logs = useAnalyticsStore((s) => s.logs)
  const errors = useTriggerStatusStore((s) => s.errors)
  const problems = useMemo(() => findProblems(macros, logs, errors, now), [macros, logs, errors, now])
  return (
    <section className="panel db-health" aria-labelledby="db-h-t">
      <div className="panel-head">
        <h2 id="db-h-t" className="panel-title"><Icon name="alert-triangle" />Health</h2>
        {problems.length > 0 && <span className={`badge ${problems[0].severe ? 'badge-danger' : 'badge-warning'}`}>{problems.length}</span>}
        <div className="panel-actions"><span className="t-xs t-faint">Macros that need attention</span></div>
      </div>
      <div className="card">
        {problems.length === 0 ? (
          <div className="db-healthy"><Empty icon="check-circle" title="Everything works">No enabled macro has a problem.</Empty></div>
        ) : (
          <div className="db-health-list" role="list">
            {problems.slice(0, 6).map((p, i) => (
              <div key={i} className="db-hrow" role="listitem">
                <span className={`db-sicon is-${p.severe ? 'danger' : 'warn'}`}><Icon name={p.severe ? 'alert-circle' : 'alert-triangle'} /></span>
                <div className="db-srow-text">
                  <div className="db-srow-title"><span className="t-trunc">{p.macro.name}</span><span className={`db-kind is-${p.severe ? 'danger' : 'warn'}`}>{p.kind}</span></div>
                  <div className="db-srow-sub" title={p.text}>{p.text}</div>
                </div>
                <Button size="sm" iconRight="arrow-right" onClick={() => openMacro(p.macro.id, p.tab)}>Fix</Button>
              </div>
            ))}
            {problems.length > 6 && <p className="db-srow-sub db-hmore">and {problems.length - 6} more</p>}
          </div>
        )}
      </div>
    </section>
  )
}
