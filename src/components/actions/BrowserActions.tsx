import { MacroAction } from '../../store/macroStore'
import { theme } from '../../styles/theme'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

const browserBanner = (
  <div style={{ padding: '8px 12px', background: '#3d3520', borderRadius: 4, marginBottom: 8, fontSize: 12, color: '#d7ba7d' }}>
    Browser automation requires Chrome DevTools Protocol. Chrome/Edge must be running with remote debugging enabled.
  </div>
)

export function BrowserActionConfig({ action, onChange }: ActionConfigProps) {
  switch (action.type) {
    case 'new_browser_tab':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {browserBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>URL:</label>
            <input
              value={(action.params.url as string) || ''}
              onChange={(e) => onChange({ ...action.params, url: e.target.value })}
              placeholder="https://... (leave empty for blank tab)"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
        </div>
      )
    case 'next_browser_tab':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {browserBanner}
          <div style={infoStyle}>
            <p>Switches to the next browser tab.</p>
            <p style={{ color: theme.textMuted, fontSize: '12px' }}>No configuration needed.</p>
          </div>
        </div>
      )
    case 'prev_browser_tab':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {browserBanner}
          <div style={infoStyle}>
            <p>Switches to the previous browser tab.</p>
            <p style={{ color: theme.textMuted, fontSize: '12px' }}>No configuration needed.</p>
          </div>
        </div>
      )
    case 'select_browser_tab':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {browserBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Tab index:</label>
            <input
              type="number"
              value={(action.params.tabIndex as number) ?? ''}
              onChange={(e) => onChange({ ...action.params, tabIndex: e.target.value ? parseInt(e.target.value) : undefined })}
              placeholder="0-based index"
              style={{ ...inputStyle, width: '100px' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Or tab title:</label>
            <input
              value={(action.params.tabTitle as string) || ''}
              onChange={(e) => onChange({ ...action.params, tabTitle: e.target.value })}
              placeholder="Partial title match"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
        </div>
      )
    case 'set_browser_url':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {browserBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>URL:</label>
            <input
              value={(action.params.url as string) || ''}
              onChange={(e) => onChange({ ...action.params, url: e.target.value })}
              placeholder="https://example.com"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
        </div>
      )
    case 'get_browser_field':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {browserBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Field name:</label>
            <input
              value={(action.params.fieldName as string) || ''}
              onChange={(e) => onChange({ ...action.params, fieldName: e.target.value })}
              placeholder="CSS selector or name attribute"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Store in variable:</label>
            <input
              value={(action.params.variable as string) || ''}
              onChange={(e) => onChange({ ...action.params, variable: e.target.value })}
              placeholder="resultVar"
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
        </div>
      )
    case 'set_browser_field':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {browserBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Field name:</label>
            <input
              value={(action.params.fieldName as string) || ''}
              onChange={(e) => onChange({ ...action.params, fieldName: e.target.value })}
              placeholder="CSS selector or name attribute"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Value:</label>
            <input
              value={(action.params.value as string) || ''}
              onChange={(e) => onChange({ ...action.params, value: e.target.value })}
              placeholder="Value to set"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
        </div>
      )
    case 'set_browser_checkbox':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {browserBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Field name:</label>
            <input
              value={(action.params.fieldName as string) || ''}
              onChange={(e) => onChange({ ...action.params, fieldName: e.target.value })}
              placeholder="CSS selector or name attribute"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', ...labelStyle, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={(action.params.checked as boolean) ?? true}
              onChange={(e) => onChange({ ...action.params, checked: e.target.checked })}
              style={{ accentColor: theme.accent }}
            />
            Checked
          </label>
        </div>
      )
    case 'submit_browser_form':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {browserBanner}
          <div style={infoStyle}>
            <p>Submits the currently focused form in the browser.</p>
            <p style={{ color: theme.textMuted, fontSize: '12px' }}>No configuration needed.</p>
          </div>
        </div>
      )
    case 'click_browser_link':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {browserBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Link text:</label>
            <input
              value={(action.params.linkText as string) || ''}
              onChange={(e) => onChange({ ...action.params, linkText: e.target.value })}
              placeholder="Visible link text to click"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
        </div>
      )
    case 'focus_browser_field':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {browserBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Field name:</label>
            <input
              value={(action.params.fieldName as string) || ''}
              onChange={(e) => onChange({ ...action.params, fieldName: e.target.value })}
              placeholder="CSS selector or name attribute"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
        </div>
      )
    case 'wait_for_browser_load':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {browserBanner}
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Timeout (ms):</label>
            <input
              type="number"
              value={(action.params.timeout as number) ?? 30000}
              onChange={(e) => onChange({ ...action.params, timeout: parseInt(e.target.value) || 30000 })}
              placeholder="30000"
              style={{ ...inputStyle, width: '120px' }}
            />
          </div>
        </div>
      )
    case 'execute_js_in_browser':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {browserBanner}
          <div>
            <label style={labelStyle}>JavaScript:</label>
            <textarea
              value={(action.params.script as string) || ''}
              onChange={(e) => onChange({ ...action.params, script: e.target.value })}
              placeholder="document.querySelector('...');"
              rows={6}
              style={{ ...inputStyle, fontFamily: 'Consolas, monospace', resize: 'vertical' }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Store result in variable:</label>
            <input
              value={(action.params.variable as string) || ''}
              onChange={(e) => onChange({ ...action.params, variable: e.target.value })}
              placeholder="resultVar (optional)"
              style={{ ...inputStyle, width: '140px' }}
            />
          </div>
        </div>
      )
    default:
      return null
  }
}

const infoStyle: React.CSSProperties = {
  padding: '8px 12px',
  background: theme.bgInput,
  borderRadius: 4,
  fontSize: 13,
  color: theme.textBright,
}
const labelStyle: React.CSSProperties = { fontSize: '11px', color: theme.textDim }
const inputStyle: React.CSSProperties = { background: theme.bgInput, border: `1px solid ${theme.borderLight}`, borderRadius: theme.radius, padding: '4px 8px', color: theme.textBright, fontSize: '13px' }
const selectStyle: React.CSSProperties = { ...inputStyle }
