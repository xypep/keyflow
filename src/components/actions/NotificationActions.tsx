import { MacroAction } from '../../store/macroStore'
import { theme } from '../../styles/theme'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

export function NotificationActionConfig({ action, onChange }: ActionConfigProps) {
  switch (action.type) {
    case 'system_notification':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Title:</label>
            <input
              value={(action.params.title as string) || 'KeyFlow'}
              onChange={(e) => onChange({ title: e.target.value })}
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Message:</label>
            <input
              value={(action.params.message as string) || ''}
              onChange={(e) => onChange({ message: e.target.value })}
              placeholder="Notification text..."
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
        </div>
      )
    case 'alert':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Title:</label>
            <input
              value={(action.params.title as string) || 'Alert'}
              onChange={(e) => onChange({ title: e.target.value })}
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <textarea
            value={(action.params.message as string) || ''}
            onChange={(e) => onChange({ message: e.target.value })}
            placeholder="Alert message..."
            rows={2}
            style={textareaStyle}
          />
        </div>
      )
    case 'beep':
      return (
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <label style={labelStyle}>Frequency (Hz):</label>
          <input
            type="number" min={37} max={32767}
            value={(action.params.frequency as number) || 750}
            onChange={(e) => onChange({ frequency: parseInt(e.target.value) || 750 })}
            style={{ ...inputStyle, width: '80px', fontFamily: 'Consolas, monospace' }}
          />
          <label style={labelStyle}>Duration (ms):</label>
          <input
            type="number" min={50} max={10000}
            value={(action.params.duration as number) || 300}
            onChange={(e) => onChange({ duration: parseInt(e.target.value) || 300 })}
            style={{ ...inputStyle, width: '80px', fontFamily: 'Consolas, monospace' }}
          />
        </div>
      )
    case 'speak_text':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label style={labelStyle}>Text to speak:</label>
          <textarea
            value={(action.params.text as string) || ''}
            onChange={(e) => onChange({ text: e.target.value })}
            placeholder="Hello, this is KeyFlow speaking."
            rows={2}
            style={textareaStyle}
          />
        </div>
      )
    case 'log':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={labelStyle}>Message:</label>
          <input
            value={(action.params.message as string) || ''}
            onChange={(e) => onChange({ message: e.target.value })}
            placeholder="Log message..."
            style={{ ...inputStyle, flex: 1 }}
          />
        </div>
      )
    default:
      return null
  }
}

const labelStyle: React.CSSProperties = { fontSize: '11px', color: theme.textDim }
const inputStyle: React.CSSProperties = { background: theme.bgInput, border: `1px solid ${theme.borderLight}`, borderRadius: theme.radius, padding: '4px 8px', color: theme.textBright, fontSize: '13px' }
const textareaStyle: React.CSSProperties = { ...inputStyle, fontFamily: 'Consolas, monospace', resize: 'vertical' as const, minHeight: '50px', padding: '8px' }
