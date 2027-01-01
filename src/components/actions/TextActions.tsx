import { MacroAction } from '../../store/macroStore'
import { inputStyle, labelStyle, textareaStyle } from './styles'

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
