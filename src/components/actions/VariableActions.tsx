import { MacroAction } from '../../store/macroStore'
import { theme } from '../../styles/theme'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

const FILTER_OPTIONS = [
  { value: 'uppercase', label: 'UPPERCASE' },
  { value: 'lowercase', label: 'lowercase' },
  { value: 'trim', label: 'Trim whitespace' },
  { value: 'sort_lines', label: 'Sort lines' },
  { value: 'reverse_lines', label: 'Reverse lines' },
  { value: 'remove_duplicate_lines', label: 'Remove duplicates' },
  { value: 'length', label: 'Get length' },
  { value: 'word_count', label: 'Word count' },
  { value: 'line_count', label: 'Line count' },
  { value: 'reverse', label: 'Reverse string' },
  { value: 'url_encode', label: 'URL Encode' },
  { value: 'url_decode', label: 'URL Decode' },
]

export function VariableActionConfig({ action, onChange }: ActionConfigProps) {
  switch (action.type) {
    case 'set_variable':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Variable:</label>
            <input
              value={(action.params.variable as string) || ''}
              onChange={(e) => onChange({ variable: e.target.value })}
              placeholder="myVar"
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Value:</label>
            <input
              value={(action.params.value as string) || ''}
              onChange={(e) => onChange({ value: e.target.value })}
              placeholder="Text value..."
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
        </div>
      )
    case 'set_variable_calc':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Variable:</label>
            <input
              value={(action.params.variable as string) || ''}
              onChange={(e) => onChange({ variable: e.target.value })}
              placeholder="result"
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Expression:</label>
            <input
              value={(action.params.expression as string) || ''}
              onChange={(e) => onChange({ expression: e.target.value })}
              placeholder="(2 + 3) * %count%"
              style={{ ...inputStyle, flex: 1, fontFamily: 'Consolas, monospace' }}
            />
          </div>
          <div style={{ fontSize: '10px', color: theme.textMuted }}>
            Supports +, -, *, /, %, parentheses. Use %varName% for variables.
          </div>
        </div>
      )
    case 'search_replace':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '70px' }}>Variable:</label>
            <input
              value={(action.params.variable as string) || ''}
              onChange={(e) => onChange({ variable: e.target.value })}
              placeholder="myVar"
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '70px' }}>Search:</label>
            <input
              value={(action.params.search as string) || ''}
              onChange={(e) => onChange({ search: e.target.value })}
              placeholder="Find text..."
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '70px' }}>Replace:</label>
            <input
              value={(action.params.replace as string) || ''}
              onChange={(e) => onChange({ replace: e.target.value })}
              placeholder="Replace with..."
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', ...labelStyle, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={(action.params.regex as boolean) || false}
              onChange={(e) => onChange({ regex: e.target.checked })}
              style={{ accentColor: theme.accent }}
            />
            Use regular expression
          </label>
        </div>
      )
    case 'filter_variable':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Variable:</label>
            <input
              value={(action.params.variable as string) || ''}
              onChange={(e) => onChange({ variable: e.target.value })}
              placeholder="myVar"
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Filter:</label>
            <select
              value={(action.params.filter as string) || 'uppercase'}
              onChange={(e) => onChange({ filter: e.target.value })}
              style={selectStyle}
            >
              {FILTER_OPTIONS.map((f) => (
                <option key={f.value} value={f.value}>{f.label}</option>
              ))}
            </select>
          </div>
        </div>
      )
    case 'set_dictionary_value':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '70px' }}>Variable:</label>
            <input
              value={(action.params.variable as string) || ''}
              onChange={(e) => onChange({ variable: e.target.value })}
              placeholder="myDict"
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '70px' }}>Key:</label>
            <input
              value={(action.params.key as string) || ''}
              onChange={(e) => onChange({ key: e.target.value })}
              placeholder="key.subkey"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={{ ...labelStyle, width: '70px' }}>Value:</label>
            <input
              value={(action.params.value as string) || ''}
              onChange={(e) => onChange({ value: e.target.value })}
              placeholder="Value..."
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
        </div>
      )
    case 'append_variable':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Variable:</label>
            <input
              value={action.params?.variable as string ?? ''}
              onChange={(e) => onChange({ ...action.params, variable: e.target.value })}
              placeholder="myVar"
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Text to append:</label>
            <input
              value={action.params?.text as string ?? ''}
              onChange={(e) => onChange({ ...action.params, text: e.target.value })}
              placeholder="Text to append"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
        </div>
      )
    case 'prepend_variable':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Variable:</label>
            <input
              value={action.params?.variable as string ?? ''}
              onChange={(e) => onChange({ ...action.params, variable: e.target.value })}
              placeholder="myVar"
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Text to prepend:</label>
            <input
              value={action.params?.text as string ?? ''}
              onChange={(e) => onChange({ ...action.params, text: e.target.value })}
              placeholder="Text to prepend"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
        </div>
      )
    case 'substring_variable':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Variable:</label>
            <input
              value={action.params?.variable as string ?? ''}
              onChange={(e) => onChange({ ...action.params, variable: e.target.value })}
              placeholder="myVar"
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Start:</label>
            <input
              type="number"
              value={action.params?.start as number ?? 0}
              onChange={(e) => onChange({ ...action.params, start: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '80px' }}
            />
            <label style={labelStyle}>Length:</label>
            <input
              type="number"
              value={action.params?.length as number ?? -1}
              onChange={(e) => onChange({ ...action.params, length: parseInt(e.target.value) })}
              style={{ ...inputStyle, width: '80px' }}
            />
          </div>
          <div style={{ fontSize: '10px', color: theme.textMuted }}>
            Use -1 for length to get the rest of the string.
          </div>
        </div>
      )
    case 'set_json_value':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Variable:</label>
            <input
              value={action.params?.variable as string ?? ''}
              onChange={(e) => onChange({ ...action.params, variable: e.target.value })}
              placeholder="myVar"
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>JSON path (e.g., user.name):</label>
            <input
              value={action.params?.path as string ?? ''}
              onChange={(e) => onChange({ ...action.params, path: e.target.value })}
              placeholder="user.name"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Value:</label>
            <input
              value={action.params?.value as string ?? ''}
              onChange={(e) => onChange({ ...action.params, value: e.target.value })}
              placeholder="Value..."
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
        </div>
      )
    case 'set_variables_from_json':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={labelStyle}>Variable containing JSON:</label>
          <input
            value={action.params?.sourceVariable as string ?? ''}
            onChange={(e) => onChange({ ...action.params, sourceVariable: e.target.value })}
            placeholder="jsonVar"
            style={{ ...inputStyle, flex: 1 }}
          />
        </div>
      )
    case 'split_path':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>File path to split:</label>
            <input
              value={action.params?.path as string ?? ''}
              onChange={(e) => onChange({ ...action.params, path: e.target.value })}
              placeholder="C:\path\to\file.txt"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Variable prefix:</label>
            <input
              value={action.params?.variablePrefix as string ?? 'path'}
              onChange={(e) => onChange({ ...action.params, variablePrefix: e.target.value })}
              placeholder="path"
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
        </div>
      )
    case 'random_variable': {
      const mode = (action.params.mode as string) || 'integer'
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Store in variable:</label>
            <input
              value={(action.params.variable as string) || ''}
              onChange={(e) => onChange({ variable: e.target.value })}
              placeholder="randomValue"
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Type:</label>
            <select
              value={mode}
              onChange={(e) => onChange({ mode: e.target.value })}
              style={selectStyle}
            >
              <option value="integer">Random integer</option>
              <option value="float">Random decimal</option>
              <option value="uuid">UUID (random ID)</option>
            </select>
          </div>
          {mode !== 'uuid' && (
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <label style={labelStyle}>Min:</label>
              <input
                type="number"
                value={(action.params.min as number) ?? 1}
                onChange={(e) => onChange({ min: parseFloat(e.target.value) || 0 })}
                style={{ ...inputStyle, width: '80px' }}
              />
              <label style={labelStyle}>Max:</label>
              <input
                type="number"
                value={(action.params.max as number) ?? 100}
                onChange={(e) => onChange({ max: parseFloat(e.target.value) || 100 })}
                style={{ ...inputStyle, width: '80px' }}
              />
              <span style={{ fontSize: '10px', color: theme.textMuted }}>inclusive</span>
            </div>
          )}
        </div>
      )
    }
    default:
      return null
  }
}

const labelStyle: React.CSSProperties = { fontSize: '11px', color: theme.textDim }
const inputStyle: React.CSSProperties = { background: theme.bgInput, border: `1px solid ${theme.borderLight}`, borderRadius: theme.radius, padding: '4px 8px', color: theme.textBright, fontSize: '13px' }
const selectStyle: React.CSSProperties = { ...inputStyle }
