import { MacroAction } from '../../store/macroStore'
import { theme } from '../../styles/theme'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

export function WindowActionConfig({ action, onChange }: ActionConfigProps) {
  switch (action.type) {
    case 'manipulate_window':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Window title:</label>
            <input
              value={(action.params.windowTitle as string) || ''}
              onChange={(e) => onChange({ ...action.params, windowTitle: e.target.value })}
              placeholder="Window title or partial match"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Operation:</label>
            <select
              value={(action.params.operation as string) || 'maximize'}
              onChange={(e) => onChange({ ...action.params, operation: e.target.value })}
              style={selectStyle}
            >
              <option value="move">Move</option>
              <option value="resize">Resize</option>
              <option value="minimize">Minimize</option>
              <option value="maximize">Maximize</option>
              <option value="restore">Restore</option>
              <option value="close">Close</option>
              <option value="center">Center</option>
              <option value="fullscreen">Fullscreen</option>
            </select>
          </div>
          {((action.params.operation as string) === 'move' || (action.params.operation as string) === 'resize') && (
            <>
              <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                <label style={labelStyle}>X:</label>
                <input
                  type="number"
                  value={(action.params.x as number) ?? 0}
                  onChange={(e) => onChange({ ...action.params, x: parseInt(e.target.value) || 0 })}
                  style={{ ...inputStyle, width: '80px' }}
                />
                <label style={labelStyle}>Y:</label>
                <input
                  type="number"
                  value={(action.params.y as number) ?? 0}
                  onChange={(e) => onChange({ ...action.params, y: parseInt(e.target.value) || 0 })}
                  style={{ ...inputStyle, width: '80px' }}
                />
              </div>
              {(action.params.operation as string) === 'resize' && (
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <label style={labelStyle}>Width:</label>
                  <input
                    type="number"
                    value={(action.params.width as number) ?? 800}
                    onChange={(e) => onChange({ ...action.params, width: parseInt(e.target.value) || 0 })}
                    style={{ ...inputStyle, width: '80px' }}
                  />
                  <label style={labelStyle}>Height:</label>
                  <input
                    type="number"
                    value={(action.params.height as number) ?? 600}
                    onChange={(e) => onChange({ ...action.params, height: parseInt(e.target.value) || 0 })}
                    style={{ ...inputStyle, width: '80px' }}
                  />
                </div>
              )}
              {(action.params.operation as string) === 'move' && (
                <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <label style={labelStyle}>Width:</label>
                  <input
                    type="number"
                    value={(action.params.width as number) ?? 800}
                    onChange={(e) => onChange({ ...action.params, width: parseInt(e.target.value) || 0 })}
                    style={{ ...inputStyle, width: '80px' }}
                  />
                  <label style={labelStyle}>Height:</label>
                  <input
                    type="number"
                    value={(action.params.height as number) ?? 600}
                    onChange={(e) => onChange({ ...action.params, height: parseInt(e.target.value) || 0 })}
                    style={{ ...inputStyle, width: '80px' }}
                  />
                </div>
              )}
            </>
          )}
        </div>
      )
    case 'bring_window_to_front':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={labelStyle}>Window title:</label>
          <input
            value={(action.params.windowTitle as string) || ''}
            onChange={(e) => onChange({ ...action.params, windowTitle: e.target.value })}
            placeholder="Window title or partial match"
            style={{ ...inputStyle, flex: 1 }}
          />
        </div>
      )
    case 'select_window':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={labelStyle}>Window title:</label>
          <input
            value={(action.params.windowTitle as string) || ''}
            onChange={(e) => onChange({ ...action.params, windowTitle: e.target.value })}
            placeholder="Window title or partial match"
            style={{ ...inputStyle, flex: 1 }}
          />
        </div>
      )
    case 'move_window':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Window title:</label>
            <input
              value={(action.params.windowTitle as string) || ''}
              onChange={(e) => onChange({ ...action.params, windowTitle: e.target.value })}
              placeholder="Window title or partial match"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>X:</label>
            <input
              type="number"
              value={(action.params.x as number) ?? 0}
              onChange={(e) => onChange({ ...action.params, x: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '80px' }}
            />
            <label style={labelStyle}>Y:</label>
            <input
              type="number"
              value={(action.params.y as number) ?? 0}
              onChange={(e) => onChange({ ...action.params, y: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '80px' }}
            />
          </div>
        </div>
      )
    case 'resize_window':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Window title:</label>
            <input
              value={(action.params.windowTitle as string) || ''}
              onChange={(e) => onChange({ ...action.params, windowTitle: e.target.value })}
              placeholder="Window title or partial match"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Width:</label>
            <input
              type="number"
              value={(action.params.width as number) ?? 800}
              onChange={(e) => onChange({ ...action.params, width: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '80px' }}
            />
            <label style={labelStyle}>Height:</label>
            <input
              type="number"
              value={(action.params.height as number) ?? 600}
              onChange={(e) => onChange({ ...action.params, height: parseInt(e.target.value) || 0 })}
              style={{ ...inputStyle, width: '80px' }}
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
const selectStyle: React.CSSProperties = { ...inputStyle }
