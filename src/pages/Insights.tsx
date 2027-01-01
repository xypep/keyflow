import { Fragment, useMemo, useState, type KeyboardEvent } from 'react'
import { TriggerLabel } from '../components/TriggerLabel'
import { Button, CategoryIcon, Empty, Icon, PageHead, SearchField, Segmented, Tabs, confirmDialog, toast } from '../components/ui'
import { actionCategory, actionName } from '../models/actionInfo'
import { clearLogs, getExecutionsOverTime, getSuccessRate, profileActions, type ExecutionLog } from '../services/analyticsService'
import { openMacro } from '../services/runtime'
import { useAnalyticsStore } from '../store/analyticsStore'
import { useMacroStore } from '../store/macroStore'
import { useUiStore } from '../store/uiStore'
import { formatAgo, formatDate, formatDuration, formatTime, plural } from '../utils/format'

const DAYS = 30
const DAY = 86_400_000

const shortDay = (date: string) => new Date(`${date}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

function exportCsv(logs: ExecutionLog[]) {
  const cell = (value: string) => `"${value.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`
  const lines = logs.map((l) => [new Date(l.timestamp).toISOString(), cell(l.macroName), l.status, l.triggerType, l.durationMs, cell(l.error ?? '')].join(','))
  const url = URL.createObjectURL(new Blob([['time,macro,status,trigger,duration_ms,error', ...lines].join('\r\n')], { type: 'text/csv' }))
  const a = document.createElement('a')
  a.href = url
  a.download = 'keyflow-runs.csv'
  a.click()
  URL.revokeObjectURL(url)
  toast('Exported to your Downloads folder', { type: 'success' })
}

export function Insights() {
  const logs = useAnalyticsStore((s) => s.logs)
  const tab = useUiStore((s) => s.insightsTab)
  const month = useMemo(() => logs.filter((l) => l.timestamp > Date.now() - DAYS * DAY), [logs])
  const rate = getSuccessRate(month)
  return (
    <div className="scr-insights page">
      <PageHead icon="chart" title="Insights" sub={`Last ${DAYS} days · ${plural(month.length, 'run')}${rate === null ? '' : ` · ${+rate.toFixed(1)}% success`}`}>
        <Button icon="download" disabled={logs.length === 0} onClick={() => exportCsv(logs)}>Export CSV</Button>
      </PageHead>
      <div className="toolbar in-tabs">
        <Tabs
          label="Insights"
          value={tab}
          onChange={(insightsTab) => useUiStore.setState({ insightsTab })}
          tabs={[{ value: 'usage', label: 'Usage' }, { value: 'log', label: 'Log', count: logs.length || undefined }, { value: 'profiler', label: 'Profiler' }]}
        />
      </div>
      <div className="page-body scroll">
        <div className="in-pane" role="tabpanel">
          {logs.length === 0
            ? <Empty icon="chart" title="No runs yet">Every run of a macro appears here, with its duration and result.</Empty>
            : tab === 'usage' ? <Usage logs={month} /> : tab === 'log' ? <Log logs={logs} /> : <Profiler logs={logs} />}
        </div>
      </div>
    </div>
  )
}

/** The next round number that is at least as large and can be halved */
const niceMax = (value: number) => {
  const step = 10 ** Math.floor(Math.log10(Math.max(value, 1)))
  return Math.max(2, [1, 2, 4, 6, 8, 10].map((n) => n * step).find((n) => n >= value)!)
}

function Usage({ logs }: { logs: ExecutionLog[] }) {
  const [mode, setMode] = useState<'runs' | 'errors'>('runs')
  const [active, setActive] = useState<number | null>(null)
  const days = useMemo(() => getExecutionsOverTime(logs, DAYS), [logs])
  const value = (d: (typeof days)[number]) => (mode === 'runs' ? d.count : d.failed)
  const max = niceMax(Math.max(...days.map(value)))
  const total = days.reduce((sum, d) => sum + value(d), 0)
  const peak = days.reduce((best, d) => (value(d) > value(best) ? d : best))
  const average = logs.reduce((sum, l) => sum + l.durationMs, 0) / logs.length
  const rate = getSuccessRate(logs)
  const shown = active === null ? null : days[active]

  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    setActive(Math.min(DAYS - 1, Math.max(0, (active ?? DAYS) + step)))
  }

  return <>
    <div className="in-stats">
      <Stat label="Runs today" value={String(days[DAYS - 1].count)} sub={`${days[DAYS - 2].count} yesterday`} values={days.map((d) => d.count)} />
      <Stat label={`Success rate · ${DAYS} d`} value={rate === null ? '–' : `${+rate.toFixed(1)}%`} sub={`${plural(logs.length, 'run')}`} values={days.filter((d) => d.count).map((d) => 1 - d.failed / d.count)} />
      <Stat label={`Average duration · ${DAYS} d`} value={logs.length ? formatDuration(average) : '–'} values={days.filter((d) => d.count).map((d) => d.durationMs / d.count)} />
      <Stat label={`Errors · ${DAYS} d`} value={String(logs.filter((l) => l.status === 'error').length)} values={days.map((d) => d.failed)} />
    </div>
    <section className="panel in-usage" aria-labelledby="in-usage-t">
      <div className="panel-head">
        <h2 id="in-usage-t" className="panel-title"><Icon name="chart" />Usage</h2>
        <span className="t-xs t-faint">Last {DAYS} days</span>
        <div className="panel-actions"><Segmented size="sm" label="Show" value={mode} onChange={setMode} options={[{ value: 'runs', label: 'Runs' }, { value: 'errors', label: 'Errors' }]} /></div>
      </div>
      <div className="card in-chart-card">
        <div className="in-chart-total">
          <span className="in-big">{total}</span>
          <span className="t-sm t-muted">{mode === 'runs' ? 'runs' : 'failed runs'} in {DAYS} days</span>
          <span className="in-chart-meta">
            <span>Avg <b>{+(total / DAYS).toFixed(1)}</b>/day</span>
            <span>Peak <b>{value(peak)}</b>{value(peak) > 0 && ` on ${shortDay(peak.date)}`}</span>
          </span>
        </div>
        <div className="in-chart" data-mode={mode} tabIndex={0} role="group" aria-label={`${mode === 'runs' ? 'Runs' : 'Failed runs'} per day`} onKeyDown={onKeyDown} onBlur={() => setActive(null)} onPointerLeave={() => setActive(null)}>
          <div className="in-yaxis"><span>{max}</span><span>{max / 2}</span><span>0</span></div>
          <div className="in-plot">
            <div className="in-gridlines"><i /><i /><i /></div>
            <div className="in-bars">
              {days.map((d, i) => (
                <div key={d.date} className={`in-bar ${i === DAYS - 1 ? 'is-today' : ''} ${i === active ? 'is-active' : ''}`} onPointerEnter={() => setActive(i)}>
                  <i className="in-fill" style={{ transform: `scaleY(${value(d) / max})` }}>
                    {d.failed > 0 && <i className="in-err" style={{ height: mode === 'errors' ? '100%' : `${(d.failed / d.count) * 100}%` }} />}
                  </i>
                </div>
              ))}
            </div>
            {shown && (
              <div className="in-tip" data-state="open" style={{ left: `${Math.min(92, Math.max(8, ((active! + 0.5) / DAYS) * 100))}%` }}>
                <b>{shortDay(shown.date)}</b>
                <span>Runs<em>{shown.count}</em></span>
                <span>Failed<em>{shown.failed}</em></span>
              </div>
            )}
          </div>
          <div className="in-xaxis">
            {[0, 7, 15, 22, DAYS - 1].map((i) => <span key={i} style={{ left: `${((i + 0.5) / DAYS) * 100}%` }}>{i === DAYS - 1 ? 'Today' : shortDay(days[i].date)}</span>)}
          </div>
          <p className="sr-only" aria-live="polite">{shown && `${shortDay(shown.date)}: ${plural(shown.count, 'run')}, ${shown.failed} failed`}</p>
        </div>
      </div>
    </section>
  </>
}

function Stat({ label, value, sub, values }: { label: string; value: string; sub?: string; values: number[] }) {
  return (
    <div className="card card-solo in-stat">
      <span className="stat-label">{label}</span>
      <div className="in-stat-row"><span className="in-stat-value t-trunc" title={value}>{value}</span><span className="stat-delta">{sub}</span></div>
      <div className="in-spark"><Sparkline values={values} /></div>
    </div>
  )
}

/** The course of a number, without a scale */
function Sparkline({ values }: { values: number[] }) {
  const min = Math.min(...values)
  const range = Math.max(...values) - min || 1
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${((i / Math.max(1, values.length - 1)) * 200).toFixed(1)} ${(24.5 - ((v - min) / range) * 23).toFixed(1)}`).join('')
  return (
    <svg viewBox="0 0 200 26" preserveAspectRatio="none" aria-hidden="true">
      {values.length > 1 && <>
        <path d={`${line}L200 26L0 26Z`} fill="var(--accent)" opacity={0.08} />
        <path d={line} fill="none" stroke="var(--accent)" strokeWidth={1.5} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </>}
    </svg>
  )
}

const STATUS = {
  success: { label: 'Success', tone: 'success' },
  error: { label: 'Failed', tone: 'danger' },
  cancelled: { label: 'Stopped', tone: 'warning' },
} as const

const PAGE = 50

function Log({ logs }: { logs: ExecutionLog[] }) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<'all' | ExecutionLog['status']>('all')
  const [openId, setOpenId] = useState<string | null>(null)
  const [limit, setLimit] = useState(PAGE)
  const named = logs.filter((l) => l.macroName.toLowerCase().includes(query.toLowerCase()))
  const found = named.filter((l) => status === 'all' || l.status === status).reverse()
  const count = (s: ExecutionLog['status']) => named.filter((l) => l.status === s).length

  const clear = async () => {
    const ok = await confirmDialog({ title: 'Delete the log?', description: 'The usage chart and the profiler start from zero too.', confirmLabel: 'Delete', danger: true })
    if (ok) clearLogs()
  }

  return (
    <section className="panel in-logpanel" aria-labelledby="in-log-t">
      <div className="panel-head">
        <h2 id="in-log-t" className="panel-title"><Icon name="list" />Execution log</h2>
        <div className="panel-actions">
          <SearchField className="in-search" size="sm" value={query} onChange={setQuery} placeholder="Filter macros" />
          <Segmented size="sm" label="Status" value={status} onChange={setStatus} options={[
            { value: 'all', label: `All ${named.length}` },
            { value: 'success', label: `Success ${count('success')}` },
            { value: 'error', label: `Failed ${count('error')}` },
            { value: 'cancelled', label: `Stopped ${count('cancelled')}` },
          ]} />
          <Button size="sm" variant="ghost" icon="trash" tip="Delete the log" onClick={() => void clear()} />
        </div>
      </div>
      <div className="card in-log-card">
        {found.length === 0 ? <div className="in-log-empty">No run matches the filter</div> : (
          <div className="scroll-x">
            <table className="table table-hover in-log">
              <thead><tr>
                <th style={{ width: 104 }}>Status</th><th>Macro</th><th style={{ width: 190 }}>Started by</th><th style={{ width: 110 }}>When</th><th className="num" style={{ width: 84 }}>Duration</th>
                <th style={{ width: 52 }}><span className="sr-only">Details</span></th>
              </tr></thead>
              <tbody>
                {found.slice(0, limit).map((log) => {
                  const open = openId === log.id
                  return (
                    <Fragment key={log.id}>
                      <tr className={`in-log-row ${open ? 'is-open' : ''}`} onClick={() => setOpenId(open ? null : log.id)}>
                        <td><span className={`in-status t-${STATUS[log.status].tone}`}><span className={`dot dot-${STATUS[log.status].tone}`} />{STATUS[log.status].label}</span></td>
                        <td className="in-macro"><span className="t-trunc t-strong">{log.macroName}</span></td>
                        <td><StartedBy log={log} /></td>
                        <td className="t-muted" title={`${formatDate(log.timestamp)}, ${formatTime(log.timestamp)}`}>{formatAgo(log.timestamp)}</td>
                        <td className="num">{formatDuration(log.durationMs)}</td>
                        <td><button type="button" className="btn btn-ghost btn-icon btn-sm in-expand" aria-expanded={open} aria-label={`Details of ${log.macroName}`}><Icon name="chevron-down" size={14} /></button></td>
                      </tr>
                      {open && <tr className="in-detail-tr"><td colSpan={6}><Details log={log} /></td></tr>}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {found.length > limit && (
        <div className="panel-foot">
          <span>Showing {limit} of {found.length}</span>
          <span className="spacer" />
          <Button variant="ghost" size="sm" iconRight="chevron-down" onClick={() => setLimit(limit + PAGE)}>Show more</Button>
        </div>
      )}
    </section>
  )
}

function StartedBy({ log }: { log: ExecutionLog }) {
  const trigger = useMacroStore((s) => s.macros.find((m) => m.id === log.macroId)?.triggers.find((t) => t.type === log.triggerType))
  return <span className="in-trig">{trigger ? <TriggerLabel triggers={[trigger]} /> : log.triggerType === 'manual' ? 'By hand' : log.triggerType === 'macro' ? 'Other macro' : log.triggerType.replace(/_/g, ' ')}</span>
}

function Details({ log }: { log: ExecutionLog }) {
  const exists = useMacroStore((s) => s.macros.some((m) => m.id === log.macroId))
  const timings = log.actionTimings ?? []
  const total = Math.max(1, timings.reduce((sum, t) => sum + t.durationMs, 0))
  let start = 0
  return (
    <div className="in-detail">
      {log.error && <div className="in-errbox"><Icon name="alert-circle" size={14} /><span>{log.error}</span></div>}
      {timings.length > 0 && (
        <div className="in-wf">
          {timings.map((t, i) => {
            const left = (start / total) * 100
            start += t.durationMs
            return (
              <div key={i} className={`in-wf-row ${t.status === 'error' ? 'is-error' : ''}`} data-cat={actionCategory(t.actionType)}>
                <span className="in-wf-name"><span className="cat-dot" /><span className="t-trunc">{actionName(t.actionType)}</span></span>
                <span className="in-wf-track"><i style={{ left: `${left}%`, width: `max(2px, ${(t.durationMs / total) * 100}%)` }} /></span>
                <span className="in-wf-ms">{formatDuration(t.durationMs)}</span>
              </div>
            )
          })}
        </div>
      )}
      <div className="in-detail-actions">
        <span className="t-xs t-muted">{formatDate(log.timestamp)}, {formatTime(log.timestamp)}</span>
        <span className="grow" />
        {exists && <Button size="sm" iconRight="arrow-right" onClick={() => openMacro(log.macroId)}>Open macro</Button>}
      </div>
    </div>
  )
}

function Profiler({ logs }: { logs: ExecutionLog[] }) {
  const actions = useMemo(() => profileActions(logs).slice(0, 15), [logs])
  return (
    <section className="panel in-profiler" aria-labelledby="in-prof-t">
      <div className="panel-head">
        <h2 id="in-prof-t" className="panel-title"><Icon name="gauge" />Slowest actions</h2>
        <span className="t-xs t-faint">Average time per action</span>
      </div>
      <div className="card in-prof-card">
        {actions.length === 0 ? <div className="in-log-empty">No times recorded yet</div> : (
          <div className="in-prof">
            {actions.map((a, i) => (
              <div key={a.type} className="in-prof-row" data-cat={actionCategory(a.type)}>
                <span className="in-prof-rank">{i + 1}</span>
                <CategoryIcon category={actionCategory(a.type)} size="sm" />
                <span className="in-prof-main">
                  <span className="in-prof-name"><span className="t-trunc">{actionName(a.type)}</span><span className="in-prof-ms">{formatDuration(a.averageMs)}</span></span>
                  <span className="in-prof-track"><i style={{ transform: `scaleX(${a.averageMs / Math.max(1, actions[0].averageMs)})` }} /></span>
                  <span className="in-prof-sub">{a.count}× · longest {formatDuration(a.maxMs)}</span>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
