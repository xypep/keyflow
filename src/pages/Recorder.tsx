import { useEffect, useState } from 'react'
import { Button, CategoryIcon, Empty, Field, Icon, Keys, PageHead, Select, toast, type IconName } from '../components/ui'
import { actionCategory, actionName, describeAction } from '../models/actionInfo'
import { openMacro } from '../services/runtime'
import { useMacroStore, type MacroAction } from '../store/macroStore'
import { useRecorderStore } from '../store/recorderStore'
import { useUiStore } from '../store/uiStore'
import { formatTime, plural } from '../utils/format'

/** Milliseconds since the recording began, renewed ten times a second */
function useElapsed(): number {
  const { state, startedAt, durationMs } = useRecorderStore()
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (state !== 'recording') return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 100)
    return () => clearInterval(timer)
  }, [state])
  return state === 'recording' ? Math.max(0, now - startedAt) : state === 'review' ? durationMs : 0
}

const clock = (ms: number) => `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`

const isKeyboard = (a: MacroAction) => a.type === 'type_keystroke' || a.type === 'type_text'

export function Recorder() {
  const { state, actions, error, toggle } = useRecorderStore()
  const elapsed = useElapsed()
  const recording = state === 'recording'
  const count = (test: (a: MacroAction) => boolean) => String(actions.filter(test).length)
  return (
    <div className="scr-recorder page">
      <PageHead icon="record" title="Recorder" sub="Capture keys, clicks and typed text, then turn them into a macro" />
      <div className="rc-body">
        <section className="panel rc-deck">
          <div className="card rc-deck-card">
            <div className="rc-stage">
              <div className={`rc-ring ${recording ? 'is-rec' : ''}`}>
                <button type="button" className="rc-rec" aria-pressed={recording} aria-label={recording ? 'Stop recording' : 'Start recording'} data-tip={recording ? 'Stop recording' : 'Start recording'} data-tip-keys="F9" onClick={toggle}>
                  <span className="rc-rec-face"><span className="rc-dot" /><span className="rc-sq" /></span>
                </button>
              </div>
              <div className="rc-time t-num" role="timer"><span className="rc-time-main">{clock(elapsed)}</span><span className="rc-time-frac">.{Math.floor(elapsed / 100) % 10}</span></div>
              <div className="rc-status" aria-live="polite">
                <span className={`dot ${recording ? 'dot-danger dot-pulse' : 'dot-success'}`} />
                {recording ? 'Recording' : state === 'review' ? 'Recorded' : 'Ready'}
                <span className="t-faint">· Press F9 in KeyFlow to {recording ? 'stop' : 'start'}</span>
              </div>
            </div>
            <div className="rc-counts">
              <Count icon="keyboard" label="Keys" value={count(isKeyboard)} />
              <Count icon="mouse" label="Clicks" value={count((a) => a.type === 'move_click_mouse')} />
              <Count icon="timer" label="Pauses" value={count((a) => a.type === 'pause')} />
            </div>
          </div>
        </section>
        <section className="panel rc-main">
          <div className="panel-head">
            <span className="panel-title"><Icon name="list" />Recorded actions</span>
            {state === 'review' && <div className="panel-actions"><span className="t-xs t-faint">{plural(actions.length, 'action')}</span></div>}
          </div>
          <div className="card rc-card">
            {state === 'review' ? <Review /> : (
              <div className="rc-empty">
                {recording ? <Empty icon="record" title="Recording…">Work as usual in any program, only KeyFlow itself is left out. The actions appear here when you stop.</Empty> : (
                  <Empty icon="record" title="Nothing recorded yet" actions={<Button variant="primary" icon="record" onClick={toggle}>Start recording</Button>}>Press the record button, then work as usual.</Empty>
                )}
                {error && <p className="rc-hint t-danger" role="alert"><Icon name="alert-circle" size={14} />{error}</p>}
                <p className="rc-hint"><Icon name="alert-triangle" size={14} />Everything you type is recorded as plain text. Do not type passwords.</p>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}

function Count({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  return <div className="rc-count"><Icon name={icon} size={14} /><span>{label}</span><b className="t-num">{value}</b></div>
}

function Review() {
  const { actions, removeAction, discard, save } = useRecorderStore()
  const groups = useMacroStore((s) => s.groups)
  const [name, setName] = useState(() => `Recording ${formatTime(Date.now())}`)
  const [groupId, setGroupId] = useState(groups[0]?.id ?? '')
  const create = () => {
    if (groups.length === 0) useMacroStore.getState().addGroup('Recordings')
    openMacro(save(name.trim() || 'Recording', groupId || useMacroStore.getState().groups[0].id))
    toast('Recording saved as a macro', { type: 'success' })
  }
  return <>
    <div className="rc-list rc-review-list scroll">
      {actions.map((a, i) => (
        <div key={a.id} className="rc-ev">
          <span className="rc-ev-t t-num">{i + 1}</span>
          <CategoryIcon category={actionCategory(a.type)} size="sm" />
          <span className="rc-ev-label">{actionName(a.type)} <span className="t-muted">{describeAction(a)}</span></span>
          <span className="rc-ev-act"><Button variant="ghost" size="sm" icon="x" tip="Remove" onClick={() => removeAction(a.id)} /></span>
        </div>
      ))}
    </div>
    <div className="rc-save">
      <div className="rc-name-field"><Field label="Name">{(id) => <input id={id} className="input" spellCheck={false} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') create() }} />}</Field></div>
      {groups.length > 0 && <div className="field"><span className="field-label">Group</span><Select label="Group" width={180} value={groupId} options={groups.map((g) => ({ value: g.id, label: g.name }))} onChange={setGroupId} /></div>}
      <div className="rc-save-actions">
        <Button variant="ghost" onClick={discard}>Discard</Button>
        <Button variant="primary" icon="check" disabled={actions.length === 0} onClick={create}>Save as macro</Button>
      </div>
    </div>
  </>
}

/** Shows on all other pages that a recording is going on */
export function RecordingPill() {
  const recording = useRecorderStore((s) => s.state === 'recording')
  const page = useUiStore((s) => s.page)
  return recording && page !== 'recorder' ? <Pill /> : null
}

function Pill() {
  const elapsed = useElapsed()
  return (
    <div className="scr-recorder rc-host">
      <div className="rc-pill" role="status">
        <span className="rc-ov-dot" />
        <span className="rc-ov-label">Recording</span>
        <span className="rc-ov-time t-num">{clock(elapsed)}</span>
        <button type="button" className="rc-ov-stop" onClick={() => { useUiStore.getState().go('recorder'); void useRecorderStore.getState().stop() }}><span className="rc-ov-sq" />Stop<Keys keys="F9" /></button>
      </div>
    </div>
  )
}
