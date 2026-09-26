import { MacroAction } from '../../store/macroStore'
import { theme } from '../../styles/theme'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

export function PromptActionConfig({ action, onChange }: ActionConfigProps) {
  switch (action.type) {
    case 'prompt_for_input':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Dialog title:</label>
            <input
              value={(action.params.title as string) || 'Input'}
              onChange={(e) => onChange({ title: e.target.value })}
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Prompt text:</label>
            <input
              value={(action.params.message as string) || ''}
              onChange={(e) => onChange({ message: e.target.value })}
              placeholder="Enter a value:"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Default value:</label>
            <input
              value={(action.params.defaultValue as string) || ''}
              onChange={(e) => onChange({ defaultValue: e.target.value })}
              placeholder="(optional)"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Store in:</label>
            <input
              value={(action.params.variable as string) || 'userInput'}
              onChange={(e) => onChange({ variable: e.target.value })}
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
        </div>
      )
    case 'prompt_with_list':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Dialog title:</label>
            <input
              value={(action.params.title as string) || 'Select'}
              onChange={(e) => onChange({ title: e.target.value })}
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <label style={labelStyle}>Items (one per line):</label>
          <textarea
            value={(action.params.items as string) || ''}
            onChange={(e) => onChange({ items: e.target.value })}
            placeholder="Option 1&#10;Option 2&#10;Option 3"
            rows={4}
            style={textareaStyle}
          />
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Store selection in:</label>
            <input
              value={(action.params.variable as string) || 'selectedItem'}
              onChange={(e) => onChange({ variable: e.target.value })}
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
        </div>
      )
    case 'prompt_for_file':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Dialog title:</label>
            <input
              value={(action.params?.title as string) ?? ''}
              onChange={(e) => onChange({ ...action.params, title: e.target.value })}
              placeholder="Select a file"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Store in:</label>
            <input
              value={(action.params?.variable as string) ?? 'selectedFile'}
              onChange={(e) => onChange({ ...action.params, variable: e.target.value })}
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>File type filter:</label>
            <input
              value={(action.params?.fileTypes as string) ?? ''}
              onChange={(e) => onChange({ ...action.params, fileTypes: e.target.value })}
              placeholder="*.txt;*.csv"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
        </div>
      )
    case 'prompt_for_screen_rectangle':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={labelStyle}>Store in:</label>
          <input
            value={(action.params?.variable as string) ?? 'screenRect'}
            onChange={(e) => onChange({ ...action.params, variable: e.target.value })}
            style={{ ...inputStyle, width: '140px' }}
          />
        </div>
      )
    case 'custom_html_prompt':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label style={labelStyle}>HTML content for the prompt:</label>
          <textarea
            value={(action.params?.html as string) ?? ''}
            onChange={(e) => onChange({ ...action.params, html: e.target.value })}
            placeholder="<h1>Hello</h1><p>Custom HTML here...</p>"
            rows={5}
            style={textareaStyle}
          />
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Store in:</label>
            <input
              value={(action.params?.variable as string) ?? 'htmlResult'}
              onChange={(e) => onChange({ ...action.params, variable: e.target.value })}
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
        </div>
      )
    case 'display_progress':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Progress title:</label>
            <input
              value={(action.params?.title as string) ?? ''}
              onChange={(e) => onChange({ ...action.params, title: e.target.value })}
              placeholder="Processing..."
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Progress (0-100):</label>
            <input
              type="number"
              min={0}
              max={100}
              value={(action.params?.progress as number) ?? 0}
              onChange={(e) => onChange({ ...action.params, progress: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '80px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Operation:</label>
            <select
              value={(action.params?.operation as string) ?? 'show'}
              onChange={(e) => onChange({ ...action.params, operation: e.target.value })}
              style={{ ...inputStyle }}
            >
              <option value="show">Show</option>
              <option value="update">Update</option>
              <option value="hide">Hide</option>
            </select>
          </div>
        </div>
      )
    default:
      return null
  }
}

const labelStyle: React.CSSProperties = { fontSize: '11px', color: theme.textDim }
const inputStyle: React.CSSProperties = { background: theme.bgInput, border: `1px solid ${theme.borderLight}`, borderRadius: theme.radius, padding: '4px 8px', color: theme.textBright, fontSize: '13px' }
const textareaStyle: React.CSSProperties = { ...inputStyle, fontFamily: 'Consolas, monospace', resize: 'vertical' as const, minHeight: '60px', padding: '8px' }
