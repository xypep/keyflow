import { MacroAction } from '../../store/macroStore'
import { theme } from '../../styles/theme'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

export function TextActionConfig({ action, onChange }: ActionConfigProps) {
  switch (action.type) {
    case 'display_text':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <textarea
            value={(action.params.text as string) || ''}
            onChange={(e) => onChange({ text: e.target.value })}
            placeholder="Text to display..."
            rows={3}
            style={textareaStyle}
          />
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
            <label style={labelStyle}>Duration (ms):</label>
            <input
              type="number" min={500}
              value={(action.params.duration as number) || 3000}
              onChange={(e) => onChange({ duration: parseInt(e.target.value) || 3000 })}
              style={{ ...inputStyle, width: '80px', fontFamily: 'Consolas, monospace' }}
            />
            <label style={labelStyle}>Font size:</label>
            <input
              type="number" min={10} max={120}
              value={(action.params.fontSize as number) || 24}
              onChange={(e) => onChange({ fontSize: parseInt(e.target.value) || 24 })}
              style={{ ...inputStyle, width: '60px', fontFamily: 'Consolas, monospace' }}
            />
          </div>
        </div>
      )
    default:
      return null
  }
}

const labelStyle: React.CSSProperties = { fontSize: '11px', color: theme.textDim }
const inputStyle: React.CSSProperties = { background: theme.bgInput, border: `1px solid ${theme.borderLight}`, borderRadius: theme.radius, padding: '4px 8px', color: theme.textBright, fontSize: '13px' }
const textareaStyle: React.CSSProperties = { ...inputStyle, fontFamily: 'Consolas, monospace', resize: 'vertical' as const, minHeight: '50px', padding: '8px' }
