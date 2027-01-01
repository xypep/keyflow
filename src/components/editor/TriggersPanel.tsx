import { useEffect, useRef, useState } from 'react'
import { TRIGGERS, TRIGGER_TYPES, WEEKDAYS, hotkeyText, type TriggerType } from '../../models/triggerInfo'
import { useMacroStore, type AppScope, type Macro, type MacroTrigger } from '../../store/macroStore'
import { triggerKey, useTriggerStatusStore } from '../../store/triggerStatusStore'
import { PathInput } from '../common/PathInput'
import { Button, Empty, Icon, Keys, Segmented, Select, Switch, openMenu } from '../ui'

let counter = 1

export function addTriggerMenu(anchor: Element, macroId: string) {
  openMenu(anchor, TRIGGER_TYPES.map((type) => ({
    label: TRIGGERS[type].label,
    icon: TRIGGERS[type].icon,
    onSelect: () => useMacroStore.getState().addTrigger(macroId, {
      id: `trig_${Date.now()}_${counter++}`, type, enabled: true, config: { ...TRIGGERS[type].defaults },
    }),
  })), { width: 220 })
}

export function TriggersPanel({ macro }: { macro: Macro }) {
  return (
    <div className="pn-col">
      {macro.triggers.length > 0
        ? <p className="pn-intro">Any enabled trigger starts this macro.</p>
        : <div className="tr-empty"><Empty icon="zap" title="No triggers yet">Without a trigger this macro only runs when you start it yourself.</Empty></div>}
      <div className="tr-list">
        {macro.triggers.map((trigger) => <TriggerCard key={trigger.id} trigger={trigger} macroId={macro.id} />)}
      </div>
      <button type="button" className="mc-addbig is-sm" aria-haspopup="menu" onClick={(e) => addTriggerMenu(e.currentTarget, macro.id)}>
        <Icon name="plus" /><span>Add trigger</span>
      </button>
      <Scope macro={macro} />
    </div>
  )
}

function TriggerCard({ trigger, macroId }: { trigger: MacroTrigger; macroId: string }) {
  const { updateTrigger, removeTrigger } = useMacroStore.getState()
  const error = useTriggerStatusStore((s) => s.errors[triggerKey(macroId, trigger.id)])
  const info = TRIGGERS[trigger.type]
  return (
    <div className="card tr-card" data-tid={trigger.id} data-type={trigger.type} data-off={!trigger.enabled}>
      <div className="tr-head">
        <span className="tr-icon"><Icon name={info.icon} /></span>
        <Select<TriggerType>
          label="Trigger type"
          size="sm"
          value={trigger.type}
          options={TRIGGER_TYPES.map((type) => ({ value: type, label: TRIGGERS[type].label, icon: TRIGGERS[type].icon }))}
          onChange={(type) => updateTrigger(macroId, trigger.id, { type, config: { ...TRIGGERS[type].defaults } })}
        />
        <span className="grow" />
        <Switch size="sm" label={`${info.label} trigger enabled`} checked={trigger.enabled} onChange={(enabled) => updateTrigger(macroId, trigger.id, { enabled })} />
        <Button variant="ghost" size="sm" icon="trash" tip="Remove trigger" onClick={() => removeTrigger(macroId, trigger.id)} />
      </div>
      <p className="tr-desc">{info.description}</p>
      <div className="tr-body">
        <div className="tr-fields">
          <Fields trigger={trigger} set={(changes) => updateTrigger(macroId, trigger.id, { config: { ...trigger.config, ...changes } })} />
          {error && <p className="tr-note tr-error" role="alert"><Icon name="alert-circle" size={14} />Not active: {error}</p>}
        </div>
      </div>
    </div>
  )
}

interface FieldsProps {
  trigger: MacroTrigger
  /** Several settings at once, a second call would still see the old ones */
  set: (changes: Record<string, unknown>) => void
}

function Fields({ trigger: { type, config }, set }: FieldsProps) {
  const text = (key: string, label: string, placeholder: string) => (
    <label className="mc-f">
      <span className="mc-f-label">{label}</span>
      <input className="input input-sm" spellCheck={false} placeholder={placeholder} value={(config[key] as string) ?? ''} onChange={(e) => set({ [key]: e.target.value })} />
    </label>
  )
  const either = (key: string, label: string, yes: string, no: string) => (
    <div className="mc-f">
      <span className="mc-f-label">{label}</span>
      <Segmented size="sm" label={label} value={config[key] === false ? 'no' : 'yes'} options={[{ value: 'yes', label: yes }, { value: 'no', label: no }]} onChange={(v) => set({ [key]: v === 'yes' })} />
    </div>
  )
  const note = (content: React.ReactNode) => <p className="tr-note"><Icon name="info" size={14} /><span>{content}</span></p>

  switch (type) {
    case 'hotkey': return <HotkeyField config={config} set={set} />
    case 'typed_string': return <>
      {text('string', 'Text', 'e.g. brb')}
      <Switch size="sm" showLabel label="Match upper and lower case" checked={!!config.caseSensitive} onChange={(caseSensitive) => set({ caseSensitive })} />
    </>
    case 'app_focus': return <>{text('appName', 'App name or title', 'e.g. notepad.exe or Notepad')}{either('onFocus', 'When', 'It gets focus', 'It loses focus')}</>
    case 'timer': return <TimerFields config={config} set={set} />
    case 'file_watch': return <>
      <div className="mc-f"><span className="mc-f-label">Folder or file</span><PathInput mode="folder" value={(config.path as string) ?? ''} onChange={(path) => set({ path })} /></div>
      <div className="mc-f">
        <span className="mc-f-label">Watch for</span>
        <Select
          label="Watch for"
          size="sm"
          value={(config.watchType as string) || 'any'}
          options={[{ value: 'any', label: 'Any change' }, { value: 'created', label: 'File created' }, { value: 'modified', label: 'File modified' }, { value: 'deleted', label: 'File deleted' }]}
          onChange={(watchType) => set({ watchType })}
        />
      </div>
    </>
    case 'window_watch': return <>{text('titleContains', 'Window title contains', 'e.g. Save As')}{either('onAppear', 'When', 'It appears', 'It closes')}</>
    case 'clipboard_changed': return note('Starts whenever something new is copied.')
    case 'script': return note('For macros that a script or the command line starts.')
    case 'execute_macro': return note('Other macros start this one with the action “Trigger Macro by Name”.')
    case 'telegram_message': return <TelegramFields text={text} />
  }
}

function TelegramFields({ text }: { text: (key: string, label: string, placeholder: string) => React.ReactNode }) {
  return <>
    {text('chatId', 'Chat IDs that may start it', 'e.g. 123456789')}
    {text('filterText', 'Message contains', 'Any message')}
    <p className="tr-note"><Icon name="info" size={14} /><span>
      Anyone can write to a bot, so other chats are ignored. In a group, every member can start the macro. Separate several IDs with commas.
      The macro gets <code className="t-mono">%telegramText%</code>, <code className="t-mono">%telegramSender%</code> and <code className="t-mono">%telegramChatId%</code>.
      Messages sent while KeyFlow is closed do not start anything. While this trigger is on, the action “Read Telegram Messages” finds nothing.
    </span></p>
  </>
}

const MODIFIER_KEYS = ['Control', 'Shift', 'Alt', 'Meta']

function HotkeyField({ config, set }: Omit<FieldsProps, 'trigger'> & { config: Record<string, unknown> }) {
  const [recording, setRecording] = useState(false)
  const [held, setHeld] = useState<string[]>([])
  const button = useRef<HTMLButtonElement>(null)
  const keys = hotkeyText(config)
  useEffect(() => { if (recording) button.current?.focus() }, [recording])

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!recording) return
    e.preventDefault()
    e.stopPropagation()
    const modifiers = [e.ctrlKey && 'ctrl', e.shiftKey && 'shift', e.altKey && 'alt', e.metaKey && 'win'].filter((m) => m !== false)
    if (e.key === 'Escape' && modifiers.length === 0) return setRecording(false)
    if (MODIFIER_KEYS.includes(e.key)) return setHeld(modifiers)
    set({ modifiers, key: e.key.length === 1 ? e.key.toUpperCase() : e.key })
    setRecording(false)
  }

  return (
    <div className="mc-f">
      <span className="mc-f-label">Shortcut</span>
      <div className="row-flex">
        <button
          ref={button}
          type="button"
          className="btn btn-sm mc-keyrec"
          data-recording={recording}
          aria-label={recording ? 'Press the key combination' : `Shortcut: ${keys || 'not set'}. Click to change`}
          onClick={() => { setHeld([]); setRecording(true) }}
          onKeyDown={onKeyDown}
          onBlur={() => setRecording(false)}
        >
          {recording
            ? <><span className="mc-rec-dot" />{held.length ? `${hotkeyText({ modifiers: held })}+…` : 'Press a key combination…'}</>
            : keys ? <Keys keys={keys} /> : 'Click to record'}
        </button>
        {keys && !recording && <Button variant="ghost" size="sm" onClick={() => set({ modifiers: [], key: '' })}>Clear</Button>}
      </div>
      <span className="field-hint">Click, then press the key combination. Esc cancels.</span>
    </div>
  )
}

function TimerFields({ config, set }: Omit<FieldsProps, 'trigger'> & { config: Record<string, unknown> }) {
  const mode = config.mode === 'schedule' ? 'schedule' : 'interval'
  const days = (config.scheduleDays as number[]) ?? [1, 2, 3, 4, 5]
  return <>
    <div className="mc-f mc-f-wide">
      <span className="mc-f-label">Runs</span>
      <Segmented size="sm" label="Runs" value={mode} options={[{ value: 'schedule', label: 'On a schedule' }, { value: 'interval', label: 'Every …' }]} onChange={(m) => set({ mode: m })} />
    </div>
    {mode === 'schedule' ? <>
      <label className="mc-f">
        <span className="mc-f-label">Time</span>
        <input type="time" className="input input-sm mc-time" value={(config.scheduleTime as string) || '09:00'} onChange={(e) => set({ scheduleTime: e.target.value })} />
      </label>
      <div className="mc-f mc-f-wide">
        <span className="mc-f-label">Days</span>
        <div className="mc-days" role="group" aria-label="Days">
          {[1, 2, 3, 4, 5, 6, 0].map((day) => (
            <button key={day} type="button" className="chip mc-day" aria-pressed={days.includes(day)} onClick={() => set({ scheduleDays: days.includes(day) ? days.filter((d) => d !== day) : [...days, day].sort() })}>
              {WEEKDAYS[day]}
            </button>
          ))}
        </div>
      </div>
    </> : <>
      <IntervalField ms={(config.intervalMs as number) || 60000} onChange={(intervalMs) => set({ intervalMs })} />
      <Switch size="sm" showLabel label="Repeat" checked={config.repeat !== false} onChange={(repeat) => set({ repeat })} />
    </>}
  </>
}

const UNITS = { ms: 1, s: 1000, min: 60000, h: 3600000 }

function IntervalField({ ms, onChange }: { ms: number; onChange: (ms: number) => void }) {
  const [unit, setUnit] = useState<keyof typeof UNITS>(() => (['h', 'min', 's'] as const).find((u) => ms % UNITS[u] === 0) ?? 'ms')
  return (
    <div className="mc-f">
      <span className="mc-f-label">Interval</span>
      <div className="row-flex">
        <input
          type="number"
          className="input input-sm tr-interval"
          aria-label="Interval"
          min={1}
          value={+(ms / UNITS[unit]).toFixed(3)}
          onChange={(e) => onChange(Math.max(100, Math.round((Number(e.target.value) || 1) * UNITS[unit])))}
        />
        <Select label="Unit" size="sm" value={unit} options={[{ value: 'ms', label: 'Milliseconds' }, { value: 's', label: 'Seconds' }, { value: 'min', label: 'Minutes' }, { value: 'h', label: 'Hours' }]} onChange={setUnit} />
      </div>
    </div>
  )
}

function Scope({ macro }: { macro: Macro }) {
  const { mode, apps } = macro.appScope ?? { mode: 'all', apps: [] }
  const change = (scope: Partial<AppScope>) => useMacroStore.getState().updateMacro(macro.id, { appScope: { mode, apps, ...scope } })
  return (
    <section className="pn-block">
      <div className="pn-bhead">
        <h3 className="pn-h3">Where it runs</h3>
        <p className="pn-sub">Saved with the macro. The engine does not check it yet, so triggers work in all apps.</p>
      </div>
      <Segmented
        size="sm"
        block
        label="Where it runs"
        value={mode}
        options={[{ value: 'all', label: 'All apps' }, { value: 'specific', label: 'Only in…' }, { value: 'except', label: 'Except…' }]}
        onChange={(m) => change({ mode: m })}
      />
      {mode !== 'all' && (
        <label className="mc-f">
          <span className="mc-f-label">One app per line</span>
          <textarea className="textarea mc-area input-mono" rows={3} spellCheck={false} placeholder={'notepad.exe\nchrome.exe'} defaultValue={apps.join('\n')} onChange={(e) => change({ apps: e.target.value.split('\n').map((app) => app.trim()).filter(Boolean) })} />
        </label>
      )}
    </section>
  )
}
