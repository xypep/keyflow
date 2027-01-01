import { MacroAction } from '../../store/macroStore'
import { inputStyle, labelStyle, selectStyle, textareaStyle } from './styles'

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
    case 'approval':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Dialog title:</label>
            <input aria-label="Dialog title" value={(action.params.title as string) ?? ''} onChange={(e) => onChange({ title: e.target.value })} placeholder="Approval" style={{ ...inputStyle, flex: 1 }} />
          </div>
          <label style={labelStyle}>What is this about?</label>
          <textarea aria-label="Message" value={(action.params.message as string) ?? ''} onChange={(e) => onChange({ message: e.target.value })} placeholder="Send this answer? %aiAnswer%" style={textareaStyle} />
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Wait at most:</label>
            <input aria-label="Wait at most seconds" type="number" min={0} value={Number(action.params.timeoutSeconds ?? 0)} onChange={(e) => onChange({ timeoutSeconds: Math.max(0, Number(e.target.value)) })} style={{ ...inputStyle, width: '80px' }} />
            <span style={labelStyle}>{Number(action.params.timeoutSeconds ?? 0) > 0 ? 'seconds, then it counts as rejected' : 'seconds (0 = no limit)'}</span>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>If rejected:</label>
            <select aria-label="If rejected" value={(action.params.onReject as string) || 'stop'} onChange={(e) => onChange({ onReject: e.target.value })} style={{ ...selectStyle, flex: 1 }}>
              <option value="stop">Stop the macro</option>
              <option value="continue">Continue, the variable says false</option>
            </select>
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Store in:</label>
            <input aria-label="Store in" value={(action.params.variable as string) ?? ''} onChange={(e) => onChange({ variable: e.target.value })} placeholder="approved" style={{ ...inputStyle, width: '140px' }} />
            <span style={labelStyle}>true or false</span>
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
