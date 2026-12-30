import { useState, useRef, useCallback } from 'react'
import { useMacroStore, MacroTrigger } from '../../store/macroStore'
import { triggerKey, useTriggerStatusStore } from '../../store/triggerStatusStore'
import { theme } from '../../styles/theme'

let triggerIdCounter = 1

const TRIGGER_TYPES: { value: MacroTrigger['type']; label: string }[] = [
  { value: 'hotkey', label: 'Hot Key' },
  { value: 'typed_string', label: 'Typed String' },
  { value: 'app_focus', label: 'Application Focus' },
  { value: 'timer', label: 'Timer / Schedule' },
  { value: 'file_watch', label: 'File System Change' },
  { value: 'window_watch', label: 'Window Appeared/Closed' },
  { value: 'clipboard_changed', label: 'Clipboard Changed' },
  { value: 'script', label: 'By Script' },
  { value: 'execute_macro', label: 'By Execute Macro' },
  { value: 'telegram_message', label: 'Telegram Message' },
]

function getDefaultConfig(type: MacroTrigger['type']): Record<string, unknown> {
  switch (type) {
    case 'hotkey': return { key: '', modifiers: [] }
    case 'typed_string': return { string: '', caseSensitive: false }
    case 'app_focus': return { appName: '', onFocus: true }
    case 'timer': return { mode: 'interval', intervalMs: 60000, repeat: true, scheduleTime: '09:00', scheduleDays: [1,2,3,4,5] }
    case 'file_watch': return { path: '', watchType: 'any' }
    case 'window_watch': return { titleContains: '', onAppear: true }
    case 'clipboard_changed': return {}
    case 'script': return {}
    case 'execute_macro': return {}
    case 'telegram_message': return { chatId: '', filterText: '' }
  }
}

export function TriggerConfig() {
  const selectedMacro = useMacroStore((s) => s.selectedMacro())
  const addTrigger = useMacroStore((s) => s.addTrigger)
  const updateTrigger = useMacroStore((s) => s.updateTrigger)
  const removeTrigger = useMacroStore((s) => s.removeTrigger)
  const [addingType, setAddingType] = useState<MacroTrigger['type'] | null>(null)

  if (!selectedMacro) return null

  const triggers = selectedMacro.triggers

  const handleAdd = (type: MacroTrigger['type']) => {
    addTrigger(selectedMacro.id, {
      id: `trig_${Date.now()}_${triggerIdCounter++}`,
      type,
      enabled: true,
      config: getDefaultConfig(type),
    })
    setAddingType(null)
  }

  return (
    <div style={{
      background: theme.bgPanel,
      border: `1px solid ${theme.border}`,
      borderRadius: theme.radius,
      padding: '10px 12px',
      fontSize: '12px',
    }}>
      {/* Header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        marginBottom: triggers.length > 0 ? '8px' : '0',
      }}>
        <span style={{ color: theme.textBright, fontWeight: 500, flex: 1 }}>
          Triggered by any of the following:
        </span>
        <button
          onClick={() => setAddingType(addingType ? null : 'hotkey')}
          style={{
            background: 'transparent', border: `1px solid ${theme.borderLight}`,
            borderRadius: theme.radius, padding: '2px 8px',
            color: theme.textDim, fontSize: '11px', cursor: 'pointer',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.borderColor = theme.accent; e.currentTarget.style.color = theme.accent }}
          onMouseLeave={(e) => { e.currentTarget.style.borderColor = theme.borderLight; e.currentTarget.style.color = theme.textDim }}
        >
          + Add
        </button>
      </div>

      {/* Add trigger dropdown */}
      {addingType !== null && (
        <div style={{
          display: 'flex', flexWrap: 'wrap', gap: '4px',
          padding: '6px 0', marginBottom: '6px',
          borderBottom: `1px solid ${theme.border}`,
        }}>
          {TRIGGER_TYPES.map((tt) => (
            <button
              key={tt.value}
              onClick={() => handleAdd(tt.value)}
              style={{
                padding: '3px 8px', borderRadius: theme.radius,
                fontSize: '11px', cursor: 'pointer',
                background: theme.bgInput, border: `1px solid ${theme.borderLight}`,
                color: theme.textBright,
              }}
              onMouseEnter={(e) => e.currentTarget.style.background = theme.bgHover}
              onMouseLeave={(e) => e.currentTarget.style.background = theme.bgInput}
            >
              {tt.label}
            </button>
          ))}
        </div>
      )}

      {/* Trigger List */}
      {triggers.map((trigger) => (
        <TriggerRow
          key={trigger.id}
          trigger={trigger}
          macroId={selectedMacro.id}
          onUpdate={(updates) => updateTrigger(selectedMacro.id, trigger.id, updates)}
          onRemove={() => removeTrigger(selectedMacro.id, trigger.id)}
        />
      ))}

      {triggers.length === 0 && !addingType && (
        <div style={{ color: theme.textMuted, paddingLeft: '4px', fontStyle: 'italic', marginTop: '4px' }}>
          No triggers configured
        </div>
      )}
    </div>
  )
}

// ── Individual trigger row ──

function TriggerRow({ trigger, macroId, onUpdate, onRemove }: {
  trigger: MacroTrigger
  macroId: string
  onUpdate: (updates: Partial<MacroTrigger>) => void
  onRemove: () => void
}) {
  const [expanded, setExpanded] = useState(false)
  const label = TRIGGER_TYPES.find((t) => t.value === trigger.type)?.label || trigger.type
  const error = useTriggerStatusStore((s) => s.errors[triggerKey(macroId, trigger.id)])

  return (
    <div style={{
      border: `1px solid ${expanded ? theme.borderFocus : theme.border}`,
      borderRadius: theme.radius,
      marginBottom: '4px',
      overflow: 'hidden',
    }}>
      {/* Trigger header */}
      <div
        onClick={() => setExpanded(!expanded)}
        style={{
          display: 'flex', alignItems: 'center', gap: '6px',
          padding: '5px 8px', cursor: 'pointer',
        }}
        onMouseEnter={(e) => e.currentTarget.style.background = theme.bgHover}
        onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
      >
        <span
          onClick={(e) => {
            e.stopPropagation()
            onUpdate({ enabled: !trigger.enabled })
          }}
          style={{
            width: '8px', height: '8px', borderRadius: '50%',
            background: trigger.enabled ? theme.success : theme.textMuted,
            cursor: 'pointer', flexShrink: 0,
          }}
        />
        <span style={{ color: theme.textAccent, fontSize: '11px', fontWeight: 500 }}>{label}</span>
        <span style={{ color: theme.textDim, fontSize: '11px', flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {getTriggerSummary(trigger)}
        </span>
        <span style={{ fontSize: '9px', color: theme.textMuted, transform: expanded ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s' }}>▶</span>
        <button
          onClick={(e) => { e.stopPropagation(); onRemove() }}
          style={{ background: 'transparent', border: 'none', color: theme.textMuted, fontSize: '12px', cursor: 'pointer', padding: '0 2px' }}
          onMouseEnter={(e) => e.currentTarget.style.color = theme.error}
          onMouseLeave={(e) => e.currentTarget.style.color = theme.textMuted}
        >
          x
        </button>
      </div>

      {error && (
        <div style={{ padding: '0 8px 5px 22px', color: theme.error, fontSize: '11px' }}>
          Not active: {error}
        </div>
      )}

      {/* Trigger config (expanded) */}
      {expanded && (
        <div style={{ padding: '6px 10px 8px', borderTop: `1px solid ${theme.border}`, background: theme.bg }}>
          <TriggerConfigPanel trigger={trigger} onUpdate={onUpdate} />
        </div>
      )}
    </div>
  )
}

function getTriggerSummary(trigger: MacroTrigger): string {
  switch (trigger.type) {
    case 'hotkey': {
      const mods = (trigger.config.modifiers as string[]) || []
      const key = (trigger.config.key as string) || ''
      const parts = [...mods.map((m) => m.charAt(0).toUpperCase() + m.slice(1)), key.toUpperCase()]
      return parts.filter(Boolean).join(' + ') || '(not set)'
    }
    case 'typed_string':
      return (trigger.config.string as string) ? `"${trigger.config.string}"` : '(not set)'
    case 'app_focus': {
      const app = (trigger.config.appName as string) || '?'
      return `${app} ${trigger.config.onFocus ? 'gains focus' : 'loses focus'}`
    }
    case 'timer': {
      const mode = (trigger.config.mode as string) || 'interval'
      if (mode === 'schedule') {
        const time = (trigger.config.scheduleTime as string) || '09:00'
        const days = (trigger.config.scheduleDays as number[]) || []
        const dayNames = ['Su','Mo','Tu','We','Th','Fr','Sa']
        const dayStr = days.length === 7 ? 'daily' : days.map(d => dayNames[d]).join(',')
        return `at ${time} ${dayStr}`
      }
      const ms = (trigger.config.intervalMs as number) || 0
      return ms >= 60000 ? `every ${(ms / 60000).toFixed(0)}m` : `every ${(ms / 1000).toFixed(1)}s`
    }
    case 'file_watch': {
      const p = (trigger.config.path as string) || '?'
      const short = p.length > 30 ? '...' + p.slice(-27) : p
      return `${trigger.config.watchType || 'any'} in ${short}`
    }
    case 'window_watch': {
      const title = (trigger.config.titleContains as string) || '?'
      return `"${title}" ${trigger.config.onAppear ? 'appears' : 'closes'}`
    }
    case 'clipboard_changed':
      return 'any change'
    case 'script':
      return 'callable by script'
    case 'execute_macro':
      return 'callable by other macros'
    case 'telegram_message': {
      const chatId = (trigger.config.chatId as string) || ''
      const filterText = (trigger.config.filterText as string) || ''
      if (chatId && filterText) return `chat ${chatId}, contains "${filterText}"`
      if (chatId) return `chat ${chatId}`
      if (filterText) return `contains "${filterText}"`
      return 'any message'
    }
    default:
      return ''
  }
}

// ── Config panels per trigger type ──

function TriggerConfigPanel({ trigger, onUpdate }: {
  trigger: MacroTrigger
  onUpdate: (updates: Partial<MacroTrigger>) => void
}) {
  const updateConfig = (key: string, value: unknown) => {
    onUpdate({ config: { ...trigger.config, [key]: value } })
  }

  switch (trigger.type) {
    case 'hotkey':
      return <HotkeyConfig config={trigger.config} onChange={updateConfig} />
    case 'typed_string':
      return <TypedStringConfig config={trigger.config} onChange={updateConfig} />
    case 'app_focus':
      return <AppFocusConfig config={trigger.config} onChange={updateConfig} />
    case 'timer':
      return <TimerConfig config={trigger.config} onChange={updateConfig} />
    case 'file_watch':
      return <FileWatchConfig config={trigger.config} onChange={updateConfig} />
    case 'window_watch':
      return <WindowWatchConfig config={trigger.config} onChange={updateConfig} />
    case 'clipboard_changed':
      return <div style={{ color: theme.textDim, fontSize: '11px' }}>Fires whenever clipboard content changes.</div>
    case 'script':
      return <div style={{ color: theme.textDim, fontSize: '11px' }}>This macro can be triggered by a script or CLI command.</div>
    case 'execute_macro':
      return <div style={{ color: theme.textDim, fontSize: '11px' }}>This macro can be called by other macros via "Execute Macro" action.</div>
    case 'telegram_message':
      return <TelegramMessageConfig config={trigger.config} onChange={updateConfig} />
    default:
      return null
  }
}

// ── Hotkey (pill-badge key combo recorder) ──

const MODIFIER_MAP: Record<string, string> = {
  Control: 'ctrl',
  Shift: 'shift',
  Alt: 'alt',
  Meta: 'win',
}

function HotkeyConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (key: string, value: unknown) => void }) {
  const modifiers = (config.modifiers as string[]) || []
  const key = (config.key as string) || ''
  const [recording, setRecording] = useState(false)
  const recorderRef = useRef<HTMLDivElement>(null)

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    e.preventDefault()
    e.stopPropagation()

    // Collect modifiers from the event
    const newMods: string[] = []
    if (e.ctrlKey) newMods.push('ctrl')
    if (e.shiftKey) newMods.push('shift')
    if (e.altKey) newMods.push('alt')
    if (e.metaKey) newMods.push('win')

    // If it's a modifier-only press, update modifiers but wait for the main key
    if (MODIFIER_MAP[e.key]) {
      onChange('modifiers', newMods)
      return
    }

    // Got a real key — finalize the combo
    const keyName = e.key.length === 1 ? e.key.toUpperCase() : e.key
    onChange('modifiers', newMods)
    onChange('key', keyName)
    setRecording(false)
    recorderRef.current?.blur()
  }, [onChange])

  const clear = (e: React.MouseEvent) => {
    e.stopPropagation()
    onChange('modifiers', [])
    onChange('key', '')
    setRecording(false)
  }

  const hasBind = modifiers.length > 0 || key

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        {/* Recorder area */}
        <div
          ref={recorderRef}
          tabIndex={0}
          onClick={() => { setRecording(true); recorderRef.current?.focus() }}
          onKeyDown={recording ? handleKeyDown : undefined}
          onBlur={() => setRecording(false)}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '4px',
            padding: '4px 10px',
            minHeight: '28px',
            minWidth: '120px',
            background: recording ? theme.bgActive : theme.bgInput,
            border: `1px solid ${recording ? theme.accent : theme.borderLight}`,
            borderRadius: theme.radius,
            cursor: 'pointer',
            outline: 'none',
            flexWrap: 'wrap',
          }}
        >
          {hasBind ? (
            <>
              {modifiers.map((mod) => (
                <KeyPill key={mod} label={mod.charAt(0).toUpperCase() + mod.slice(1)} />
              ))}
              {key && <KeyPill label={key} accent />}
            </>
          ) : (
            <span style={{ color: theme.textMuted, fontSize: '11px', fontStyle: 'italic' }}>
              {recording ? 'Press a key combo...' : 'Click to record'}
            </span>
          )}
        </div>

        {hasBind && (
          <button
            onClick={clear}
            style={{
              background: 'transparent', border: `1px solid ${theme.borderLight}`,
              borderRadius: theme.radius, padding: '2px 8px', color: theme.textDim,
              fontSize: '11px', cursor: 'pointer',
            }}
          >
            Clear
          </button>
        )}
      </div>
    </div>
  )
}

/** Rounded pill badge for a key or modifier */
function KeyPill({ label, accent }: { label: string; accent?: boolean }) {
  return (
    <span style={{
      display: 'inline-block',
      padding: '1px 8px',
      borderRadius: '10px',
      fontSize: '11px',
      fontWeight: 600,
      fontFamily: 'Consolas, monospace',
      background: accent ? theme.accent : theme.bgToolbar,
      color: accent ? '#fff' : theme.textBright,
      border: `1px solid ${accent ? theme.accent : theme.borderLight}`,
      lineHeight: '18px',
      whiteSpace: 'nowrap',
    }}>
      {label}
    </span>
  )
}

// ── Typed String ──

function TypedStringConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (key: string, value: unknown) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <label style={labelStyle}>Trigger string:</label>
        <input
          value={(config.string as string) || ''}
          onChange={(e) => onChange('string', e.target.value)}
          placeholder="e.g. brb"
          style={{ ...inputStyle, flex: 1 }}
        />
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: '6px', ...labelStyle, cursor: 'pointer' }}>
        <input
          type="checkbox"
          checked={(config.caseSensitive as boolean) || false}
          onChange={(e) => onChange('caseSensitive', e.target.checked)}
          style={{ accentColor: theme.accent }}
        />
        Case sensitive
      </label>
    </div>
  )
}

// ── App Focus ──

function AppFocusConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (key: string, value: unknown) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <label style={labelStyle}>App name or title:</label>
        <input
          value={(config.appName as string) || ''}
          onChange={(e) => onChange('appName', e.target.value)}
          placeholder="e.g. notepad.exe or Notepad"
          style={{ ...inputStyle, flex: 1 }}
        />
      </div>
      <div style={{ display: 'flex', gap: '12px' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: '4px', ...labelStyle, cursor: 'pointer' }}>
          <input type="radio" name="focusType" checked={config.onFocus !== false}
            onChange={() => onChange('onFocus', true)} style={{ accentColor: theme.accent }} />
          On focus gained
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '4px', ...labelStyle, cursor: 'pointer' }}>
          <input type="radio" name="focusType" checked={config.onFocus === false}
            onChange={() => onChange('onFocus', false)} style={{ accentColor: theme.accent }} />
          On focus lost
        </label>
      </div>
    </div>
  )
}

// ── Timer ──

function TimerConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (key: string, value: unknown) => void }) {
  const mode = (config.mode as string) || 'interval'
  const ms = (config.intervalMs as number) || 60000
  const scheduleTime = (config.scheduleTime as string) || '09:00'
  const scheduleDays = (config.scheduleDays as number[]) || [1,2,3,4,5]
  const dayLabels = ['Su','Mo','Tu','We','Th','Fr','Sa']

  const toggleDay = (day: number) => {
    const next = scheduleDays.includes(day)
      ? scheduleDays.filter(d => d !== day)
      : [...scheduleDays, day].sort()
    onChange('scheduleDays', next)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
      {/* Mode selector */}
      <div style={{ display: 'flex', gap: '8px' }}>
        {(['interval', 'schedule'] as const).map(m => (
          <label key={m} style={{ display: 'flex', alignItems: 'center', gap: '4px', ...labelStyle, cursor: 'pointer' }}>
            <input type="radio" name="timerMode" checked={mode === m}
              onChange={() => onChange('mode', m)} style={{ accentColor: theme.accent }} />
            {m === 'interval' ? 'Interval' : 'Schedule'}
          </label>
        ))}
      </div>

      {mode === 'interval' ? (
        <>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Interval (ms):</label>
            <input
              type="number"
              min={100}
              value={ms}
              onChange={(e) => onChange('intervalMs', parseInt(e.target.value) || 1000)}
              style={{ ...inputStyle, width: '100px', fontFamily: 'Consolas, monospace' }}
            />
            <span style={{ color: theme.textMuted, fontSize: '11px' }}>
              ({ms >= 60000 ? `${(ms / 60000).toFixed(1)} min` : `${(ms / 1000).toFixed(1)} sec`})
            </span>
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', ...labelStyle, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={(config.repeat as boolean) !== false}
              onChange={(e) => onChange('repeat', e.target.checked)}
              style={{ accentColor: theme.accent }}
            />
            Repeat
          </label>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Time:</label>
            <input
              type="time"
              value={scheduleTime}
              onChange={(e) => onChange('scheduleTime', e.target.value)}
              style={{ ...inputStyle, width: '110px', fontFamily: 'Consolas, monospace' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, marginRight: '4px' }}>Days:</label>
            {dayLabels.map((label, i) => (
              <button
                key={i}
                onClick={() => toggleDay(i)}
                style={{
                  width: '28px', height: '24px',
                  fontSize: '10px', fontWeight: 600,
                  border: `1px solid ${scheduleDays.includes(i) ? theme.accent : theme.borderLight}`,
                  borderRadius: theme.radius,
                  background: scheduleDays.includes(i) ? theme.accent : 'transparent',
                  color: scheduleDays.includes(i) ? '#fff' : theme.textDim,
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}

// ── File Watch ──

function FileWatchConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (key: string, value: unknown) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <label style={labelStyle}>Path:</label>
        <input
          value={(config.path as string) || ''}
          onChange={(e) => onChange('path', e.target.value)}
          placeholder="C:\path\to\folder"
          style={{ ...inputStyle, flex: 1 }}
        />
      </div>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <label style={labelStyle}>Watch for:</label>
        <select
          value={(config.watchType as string) || 'any'}
          onChange={(e) => onChange('watchType', e.target.value)}
          style={selectStyle}
        >
          <option value="any">Any Change</option>
          <option value="created">File Created</option>
          <option value="modified">File Modified</option>
          <option value="deleted">File Deleted</option>
        </select>
      </div>
    </div>
  )
}

// ── Window Watch ──

function WindowWatchConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (key: string, value: unknown) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <label style={labelStyle}>Window title contains:</label>
        <input
          value={(config.titleContains as string) || ''}
          onChange={(e) => onChange('titleContains', e.target.value)}
          placeholder="e.g. Save As"
          style={{ ...inputStyle, flex: 1 }}
        />
      </div>
      <div style={{ display: 'flex', gap: '12px' }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: '4px', ...labelStyle, cursor: 'pointer' }}>
          <input type="radio" name="windowEvent" checked={config.onAppear !== false}
            onChange={() => onChange('onAppear', true)} style={{ accentColor: theme.accent }} />
          Window appears
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: '4px', ...labelStyle, cursor: 'pointer' }}>
          <input type="radio" name="windowEvent" checked={config.onAppear === false}
            onChange={() => onChange('onAppear', false)} style={{ accentColor: theme.accent }} />
          Window closes
        </label>
      </div>
    </div>
  )
}

// ── Telegram Message ──

function TelegramMessageConfig({ config, onChange }: { config: Record<string, unknown>; onChange: (key: string, value: unknown) => void }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      <div style={{ fontSize: '11px', color: theme.textDim, marginBottom: '2px' }}>
        Fires when your Telegram bot receives a message. Requires a Bot Token in Settings &gt; Integrations.
      </div>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <label style={labelStyle}>Filter by Chat ID:</label>
        <input
          value={(config.chatId as string) || ''}
          onChange={(e) => onChange('chatId', e.target.value)}
          placeholder="Leave empty for any chat"
          style={{ ...inputStyle, flex: 1 }}
        />
      </div>
      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
        <label style={labelStyle}>Message contains:</label>
        <input
          value={(config.filterText as string) || ''}
          onChange={(e) => onChange('filterText', e.target.value)}
          placeholder="Leave empty for any message"
          style={{ ...inputStyle, flex: 1 }}
        />
      </div>
    </div>
  )
}

// ── Shared styles ──

const inputStyle: React.CSSProperties = {
  background: theme.bgInput,
  border: `1px solid ${theme.borderLight}`,
  borderRadius: theme.radius,
  padding: '3px 8px',
  color: theme.textBright,
  fontSize: '12px',
}

const selectStyle: React.CSSProperties = {
  background: theme.bgInput,
  border: `1px solid ${theme.borderLight}`,
  borderRadius: theme.radius,
  padding: '3px 8px',
  color: theme.textBright,
  fontSize: '12px',
}

const labelStyle: React.CSSProperties = {
  fontSize: '11px',
  color: theme.textDim,
}
