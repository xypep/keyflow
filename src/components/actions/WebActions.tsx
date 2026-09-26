import { MacroAction } from '../../store/macroStore'
import { theme } from '../../styles/theme'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

export function WebActionConfig({ action, onChange }: ActionConfigProps) {
  switch (action.type) {
    case 'open_url':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={labelStyle}>URL:</label>
          <input
            value={(action.params.url as string) || ''}
            onChange={(e) => onChange({ url: e.target.value })}
            placeholder="https://example.com"
            style={{ ...inputStyle, flex: 1 }}
          />
        </div>
      )
    case 'get_url_from_browser':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={labelStyle}>Store in variable:</label>
          <input
            value={(action.params.variable as string) || 'currentUrl'}
            onChange={(e) => onChange({ variable: e.target.value })}
            style={{ ...inputStyle, width: '140px' }}
          />
        </div>
      )
    case 'http_request':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>URL:</label>
            <input
              value={(action.params?.url as string) ?? ''}
              onChange={(e) => onChange({ ...action.params, url: e.target.value })}
              placeholder="https://api.example.com/endpoint"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Method:</label>
            <select
              value={(action.params?.method as string) ?? 'GET'}
              onChange={(e) => onChange({ ...action.params, method: e.target.value })}
              style={selectStyle}
            >
              <option value="GET">GET</option>
              <option value="POST">POST</option>
              <option value="PUT">PUT</option>
              <option value="DELETE">DELETE</option>
              <option value="PATCH">PATCH</option>
            </select>
          </div>
          <label style={labelStyle}>Headers as key: value, one per line:</label>
          <textarea
            value={(action.params?.headers as string) ?? ''}
            onChange={(e) => onChange({ ...action.params, headers: e.target.value })}
            placeholder="Content-Type: application/json&#10;Authorization: Bearer token"
            rows={3}
            style={textareaStyle}
          />
          <label style={labelStyle}>Request body:</label>
          <textarea
            value={(action.params?.body as string) ?? ''}
            onChange={(e) => onChange({ ...action.params, body: e.target.value })}
            placeholder='{"key": "value"}'
            rows={3}
            style={textareaStyle}
          />
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Variable for response:</label>
            <input
              value={(action.params?.variable as string) ?? 'httpResponse'}
              onChange={(e) => onChange({ ...action.params, variable: e.target.value })}
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
        </div>
      )
    case 'search_the_web':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Search query:</label>
            <input
              value={(action.params?.query as string) ?? ''}
              onChange={(e) => onChange({ ...action.params, query: e.target.value })}
              placeholder="Search query..."
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Engine:</label>
            <select
              value={(action.params?.engine as string) ?? 'google'}
              onChange={(e) => onChange({ ...action.params, engine: e.target.value })}
              style={selectStyle}
            >
              <option value="google">Google</option>
              <option value="bing">Bing</option>
              <option value="duckduckgo">DuckDuckGo</option>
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
const selectStyle: React.CSSProperties = { ...inputStyle }
const textareaStyle: React.CSSProperties = { ...inputStyle, fontFamily: 'Consolas, monospace', resize: 'vertical' as const, minHeight: '50px', padding: '8px' }
