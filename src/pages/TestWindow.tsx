import { useEffect, useRef, useState } from 'react'
import { TriggerLabel } from '../components/TriggerLabel'
import { Button, CategoryIcon, Empty, Icon, PageHead, Segmented, Select, Tabs, Tactile } from '../components/ui'
import { actionCategory, actionName, flattenActions } from '../models/actionInfo'
import { cancelMacro } from '../services/macroRunner'
import { expectedActions, startTest } from '../services/runtime'
import { useMacroStore } from '../store/macroStore'
import { useTestStore, type ExpectedAction, type TestAction, type TestRun } from '../store/testStore'
import { formatDuration, plural } from '../utils/format'

const MODES = { sandbox: 'Dry run', live: 'Live' }

export function TestWindow() {
  const { mode, setMode, currentRun } = useTestStore()
  const macros = useMacroStore((s) => s.macros)
  const selectedId = useMacroStore((s) => s.selectedMacroId)
  const running = !!currentRun && !currentRun.finished
  const [chosenId, setChosenId] = useState(currentRun?.macroId ?? selectedId)
  const macroId = running ? currentRun.macroId : chosenId
  const macro = macros.find((m) => m.id === macroId) ?? macros[0]
  const run = currentRun?.macroId === macro?.id ? currentRun : null
  const empty = !macro || macro.actions.length === 0

  return (
    <div className="scr-test page">
      <PageHead icon="flask" title="Test window" sub="Run a macro step by step and check what actually happened">
        <Button variant="danger" icon="stop" disabled={!running} onClick={() => void cancelMacro(macro!.id)}>Stop</Button>
        <Tactile variant={mode === 'live' ? 'danger' : 'accent'} icon="play" disabled={running || empty} onClick={() => macro && void startTest(macro)}>{run ? 'Run again' : MODES[mode]}</Tactile>
      </PageHead>
      <div className="toolbar tw-toolbar">
        <span className="t-label">Macro</span>
        <Select label="Macro" width={240} value={macro?.id ?? ''} placeholder="No macros yet" options={macros.map((m) => ({ value: m.id, label: m.name, disabled: running }))} onChange={setChosenId} />
        {macro && <span className="tw-trig"><span className="t-xs t-muted"><TriggerLabel triggers={macro.triggers} /></span></span>}
        <span className="divider-v" />
        <Segmented label="Mode" value={mode} onChange={setMode} options={[
          { value: 'sandbox', label: MODES.sandbox, icon: 'eye', tip: 'Walk through the actions without doing them', disabled: running },
          { value: 'live', label: MODES.live, icon: 'zap', tip: 'Really send keys, clicks and commands', disabled: running },
        ]} />
        {mode === 'live' && <span className="tw-live-note" role="note"><Icon name="alert-triangle" size={14} />Live really does everything</span>}
      </div>
      <div className="tw-body">
        <Feed run={run} macroName={macro?.name ?? ''} total={macro ? flattenActions(macro.actions).length : 0} />
        <Comparison run={run} macroId={macro?.id} />
      </div>
    </div>
  )
}

const ROW_STATES: Record<TestAction['status'], { status: string; mark: React.ReactNode }> = {
  pending: { status: 'running', mark: <span className="spinner tw-spin" /> },
  success: { status: 'ok', mark: <span className="tw-st is-ok"><Icon name="check" size={10} /></span> },
  error: { status: 'error', mark: <span className="tw-st is-err"><Icon name="x" size={10} /></span> },
  cancelled: { status: 'cancelled', mark: <span className="tw-st is-skip"><Icon name="minus" size={10} /></span> },
}

/** The engine names actions it cannot describe by their type. */
const textOf = (a: TestAction) => a.error ?? (a.description === a.actionType ? '' : a.description)

function Feed({ run, macroName, total }: { run: TestRun | null; macroName: string; total: number }) {
  const list = useRef<HTMLDivElement>(null)
  const actions = run?.actions ?? []
  const ended = actions.filter((a) => a.status !== 'pending')
  const count = (status: TestAction['status']) => actions.filter((a) => a.status === status).length
  const ms = run?.totalMs ?? actions.reduce((sum, a) => sum + (a.durationMs ?? 0), 0)
  const [tone, state] = !run ? ['', 'Idle'] : !run.finished ? ['is-run', 'Running'] : run.error ? ['is-err', 'Failed'] : count('cancelled') || !run.success ? ['is-warn', 'Stopped'] : ['is-ok', 'Passed']

  useEffect(() => { list.current?.lastElementChild?.scrollIntoView({ block: 'nearest' }) }, [actions.length])

  return (
    <section className="panel tw-col">
      <div className="panel-head">
        <span className="panel-title"><Icon name="activity" />Live action feed</span>
        <div className="panel-actions"><span className={`tw-state ${tone}`} role="status"><span className="dot" /><span>{state}</span></span></div>
      </div>
      <div className="card tw-card">
        <div className="tw-sum">
          <div className="tw-sum-row">
            <span className="t-xs t-muted">Steps</span><span className="t-num">{ended.length}{run ? '' : ` / ${total}`}</span>
            <span className="tw-dotsep" />
            <span className="t-xs t-muted">Time</span><span className="t-num">{formatDuration(ms)}</span>
            <span className="spacer" />
            <div className="tw-counts">
              <span className="badge badge-success" data-tip="Passed"><Icon name="check" size={10} />{count('success')}</span>
              <span className="badge badge-danger" data-tip="Failed"><Icon name="x" size={10} />{count('error')}</span>
            </div>
          </div>
        </div>
        <div className="tw-feed-head"><span>#</span><span /><span>Action</span><span>Result</span><span className="ta-r">Time</span></div>
        <div className="tw-feed scroll" ref={list}>
          {run?.finished && run.error && actions.every((a) => a.status !== 'error') && <p className="tw-err"><Icon name="alert-circle" size={12} />{run.error}</p>}
          {actions.length === 0 && !run && (
            <div className="tw-empty">
              <Empty icon="flask" title="Ready">{total ? `${plural(total, 'action')} in “${macroName}”. A dry run does not change anything on this computer.` : 'This macro has no actions yet.'}</Empty>
            </div>
          )}
          {actions.map((a) => (
            <div key={a.index} className="tw-row" data-status={ROW_STATES[a.status].status}>
              <span className="tw-idx t-num">{a.index}</span>
              <span className="tw-stc">{ROW_STATES[a.status].mark}</span>
              <span className="tw-act"><CategoryIcon category={actionCategory(a.actionType)} size="sm" /><span className="tw-name">{actionName(a.actionType)}</span></span>
              <span className="tw-val" title={textOf(a)}>{textOf(a)}</span>
              <span className="tw-ms t-num">{a.durationMs === undefined ? '' : formatDuration(a.durationMs)}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function Comparison({ run, macroId }: { run: TestRun | null; macroId?: string }) {
  const [tab, setTab] = useState<'expected' | 'previous'>('expected')
  const expectedInRun = useTestStore((s) => s.expectedActions)
  const previous = useTestStore((s) => (s.previousRun?.macroId === macroId ? s.previousRun : null))
  const macro = useMacroStore((s) => s.macros.find((m) => m.id === macroId))
  const expected = run ? expectedInRun : expectedActions(macro?.actions ?? [])
  return (
    <section className="panel tw-col">
      <div className="panel-head"><span className="panel-title"><Icon name="diff" />Comparison</span></div>
      <div className="card tw-card">
        <div className="tw-tabs"><Tabs label="Comparison" value={tab} onChange={setTab} tabs={[{ value: 'expected', label: 'Expected vs actual' }, { value: 'previous', label: 'Previous vs current' }]} /></div>
        <div className="tw-cmp scroll" role="tabpanel">
          {tab === 'expected' ? <Expected expected={expected} run={run} /> : <Previous previous={previous} run={run} />}
        </div>
      </div>
      <div className="panel-foot tw-legend">
        <span className="tw-lg"><i className="is-match" />Match</span>
        <span className="tw-lg"><i className="is-error" />Failed</span>
        <span className="tw-lg"><i className="is-missing" />Not run</span>
      </div>
    </section>
  )
}

const MARKS = { match: 'check', error: 'x', missing: 'minus', pending: 'dot' } as const

/** Every action of the macro with what it did, over all rounds of a loop. */
function Expected({ expected, run }: { expected: ExpectedAction[]; run: TestRun | null }) {
  if (expected.length === 0) return <Empty icon="diff" title="Nothing to compare">Add actions to this macro first.</Empty>
  return <>
    <div className="tw-cmp-head"><span>#</span><span>Expected</span><span>Actual</span><span /></div>
    {expected.map((exp, i) => {
      const runs = run?.actions.filter((a) => a.actionId === exp.id) ?? []
      const act = runs.find((a) => a.status === 'error') ?? runs[runs.length - 1]
      // Live, the engine only reports a block as a whole
      const inBlock = !act && exp.nested && run?.mode === 'live'
      const state = act ? (act.status === 'error' ? 'error' : act.status === 'success' ? 'match' : 'pending') : run?.finished && !inBlock ? 'missing' : 'pending'
      return (
        <div key={exp.id} className="tw-c-row" data-state={state}>
          <span className="tw-idx t-num">{i + 1}</span>
          <span className="tw-c-a"><span className="tw-c-name">{actionName(exp.type)}</span>{exp.description}</span>
          <span className="tw-c-b">{act ? `${textOf(act) || 'Done'}${runs.length > 1 ? ` · ${runs.length}×` : ''}` : inBlock ? 'part of its block' : run?.finished ? <span className="tw-missing">not run</span> : '—'}</span>
          <span className="tw-c-i"><Icon name={MARKS[state]} size={10} /></span>
        </div>
      )
    })}
  </>
}

function Previous({ previous, run }: { previous: TestRun | null; run: TestRun | null }) {
  if (!run || !previous) return <Empty icon="history" title="Run it twice">The times of the last two runs appear here side by side.</Empty>
  const length = Math.max(previous.actions.length, run.actions.length)
  return <>
    <div className="tw-p-head"><span>#</span><span>Action</span><span className="ta-r">Before</span><span className="ta-r">Now</span><span className="ta-r">Change</span></div>
    {Array.from({ length }, (_, i) => {
      const before = previous.actions[i]
      const now = run.actions[i]
      const change = before?.durationMs !== undefined && now?.durationMs !== undefined ? now.durationMs - before.durationMs : null
      const type = (now ?? before).actionType
      return (
        <div key={i} className="tw-p-row">
          <span className="tw-idx t-num">{i + 1}</span>
          <span className="tw-p-act"><CategoryIcon category={actionCategory(type)} size="sm" /><span className="t-trunc">{actionName(type)}</span></span>
          <span className="ta-r t-num">{before?.durationMs === undefined ? '—' : formatDuration(before.durationMs)}</span>
          <span className="ta-r t-num">{now?.durationMs === undefined ? '—' : formatDuration(now.durationMs)}</span>
          <span className={`ta-r t-num tw-delta ${change === null || Math.abs(change) < 20 ? 'is-flat' : change > 0 ? 'is-slower' : 'is-faster'}`}>{change === null ? '—' : `${change > 0 ? '+' : change < 0 ? '−' : ''}${formatDuration(Math.abs(change))}`}</span>
        </div>
      )
    })}
  </>
}
