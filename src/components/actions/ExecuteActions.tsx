import { MacroAction } from '../../store/macroStore'
import { theme } from '../../styles/theme'
import { PathInput } from '../common/PathInput'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

export function ExecuteActionConfig({ action, onChange }: ActionConfigProps) {
  switch (action.type) {
    case 'execute_shell_script':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Shell:</label>
            <select
              value={(action.params.shell as string) || 'powershell'}
              onChange={(e) => onChange({ shell: e.target.value })}
              style={selectStyle}
            >
              <option value="powershell">PowerShell</option>
              <option value="cmd">CMD (cmd.exe)</option>
            </select>
          </div>
          <label style={labelStyle}>Script:</label>
          <textarea
            value={(action.params.script as string) || ''}
            onChange={(e) => onChange({ script: e.target.value })}
            placeholder={
              (action.params.shell as string) === 'cmd'
                ? 'echo Hello World'
                : 'Write-Output "Hello World"'
            }
            rows={8}
            style={codeStyle}
          />
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Timeout (ms):</label>
            <input
              type="number"
              value={(action.params.timeout as number) || 30000}
              onChange={(e) => onChange({ timeout: parseInt(e.target.value) || 30000 })}
              min={1000}
              step={1000}
              style={{ ...inputStyle, width: '100px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Working dir:</label>
            <PathInput
              value={(action.params.workingDirectory as string) || ''}
              onChange={(workingDirectory) => onChange({ workingDirectory })}
              mode="folder"
              placeholder="(default)"
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Store output in:</label>
            <input
              value={(action.params.variable as string) || 'scriptOutput'}
              onChange={(e) => onChange({ variable: e.target.value })}
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
        </div>
      )
    case 'execute_javascript':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <label style={labelStyle}>JavaScript:</label>
          <textarea
            value={(action.params.script as string) || ''}
            onChange={(e) => onChange({ script: e.target.value })}
            placeholder={`// Access variables: kf.getVariable("name")\n// Set variables: kf.setVariable("name", "value")\n// Clipboard: kf.getClipboard(), kf.setClipboard("text")\n// Return a value to store in the output variable:\nreturn "Hello from JS!";`}
            rows={10}
            style={codeStyle}
          />
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Timeout (ms):</label>
            <input
              type="number"
              value={(action.params.timeout as number) || 10000}
              onChange={(e) => onChange({ timeout: parseInt(e.target.value) || 10000 })}
              min={1000}
              step={1000}
              style={{ ...inputStyle, width: '100px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '90px' }}>Store result in:</label>
            <input
              value={(action.params.variable as string) || 'jsResult'}
              onChange={(e) => onChange({ variable: e.target.value })}
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
          <div style={{ fontSize: '10px', color: theme.textMuted, marginTop: '4px' }}>
            Available API: kf.getVariable(), kf.setVariable(), kf.getClipboard(), kf.setClipboard(), kf.log()
          </div>
        </div>
      )
    default:
      return null
  }
}

const labelStyle: React.CSSProperties = { fontSize: '11px', color: theme.textDim }
const inputStyle: React.CSSProperties = { background: theme.bgInput, border: `1px solid ${theme.borderLight}`, borderRadius: theme.radius, padding: '4px 8px', color: theme.textBright, fontSize: '13px' }
const selectStyle: React.CSSProperties = { ...inputStyle, cursor: 'pointer' }
const codeStyle: React.CSSProperties = {
  background: theme.bgInput,
  border: `1px solid ${theme.borderLight}`,
  borderRadius: theme.radius,
  padding: '8px',
  color: theme.textBright,
  fontSize: '12px',
  fontFamily: 'Consolas, "Courier New", monospace',
  resize: 'vertical' as const,
  minHeight: '120px',
  lineHeight: '1.5',
  tabSize: 2,
}
