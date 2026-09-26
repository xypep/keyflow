import { MacroAction } from '../../store/macroStore'
import { theme } from '../../styles/theme'
import { PathInput } from '../common/PathInput'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

export function SystemActionConfig({ action, onChange }: ActionConfigProps) {
  switch (action.type) {
    case 'activate_app':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={labelStyle}>Application:</label>
          <input
            value={(action.params.appName as string) || ''}
            onChange={(e) => onChange({ appName: e.target.value })}
            placeholder="Window title or process name"
            style={{ ...inputStyle, flex: 1 }}
          />
        </div>
      )
    case 'quit_app':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Process name:</label>
            <input
              value={(action.params.appName as string) || ''}
              onChange={(e) => onChange({ appName: e.target.value })}
              placeholder="e.g. notepad.exe"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', ...labelStyle, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={(action.params.force as boolean) || false}
              onChange={(e) => onChange({ force: e.target.checked })}
              style={{ accentColor: theme.accent }}
            />
            Force quit (kill process)
          </label>
        </div>
      )
    case 'hide_app':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Window title:</label>
            <input
              value={(action.params.appName as string) || ''}
              onChange={(e) => onChange({ appName: e.target.value })}
              placeholder="Window title"
              style={{ ...inputStyle, flex: 1 }}
            />
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Action:</label>
            <select
              value={(action.params.action as string) || 'minimize'}
              onChange={(e) => onChange({ action: e.target.value })}
              style={selectStyle}
            >
              <option value="minimize">Minimize</option>
              <option value="restore">Restore</option>
              <option value="hide">Hide</option>
              <option value="show">Show</option>
            </select>
          </div>
        </div>
      )
    case 'system_sleep':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={labelStyle}>Action:</label>
          <select
            value={(action.params.action as string) || 'sleep'}
            onChange={(e) => onChange({ action: e.target.value })}
            style={selectStyle}
          >
            <option value="sleep">Sleep</option>
            <option value="lock">Lock Screen</option>
            <option value="restart">Restart</option>
            <option value="shutdown">Shutdown</option>
          </select>
        </div>
      )
    case 'set_volume':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <label style={labelStyle}>Action:</label>
            <select
              value={(action.params.action as string) || 'set'}
              onChange={(e) => onChange({ action: e.target.value })}
              style={selectStyle}
            >
              <option value="set">Set Volume</option>
              <option value="mute">Mute</option>
              <option value="unmute">Unmute</option>
            </select>
          </div>
          {(action.params.action as string) !== 'mute' && (action.params.action as string) !== 'unmute' && (
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <label style={labelStyle}>Level:</label>
              <input
                type="range" min={0} max={100}
                value={(action.params.level as number) || 50}
                onChange={(e) => onChange({ level: parseInt(e.target.value) })}
                style={{ flex: 1, accentColor: theme.accent }}
              />
              <span style={{ fontSize: '12px', color: theme.textBright, fontFamily: 'Consolas, monospace', width: '36px' }}>
                {(action.params.level as number) || 50}%
              </span>
            </div>
          )}
        </div>
      )
    case 'set_brightness':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={labelStyle}>Brightness:</label>
          <input
            type="range" min={0} max={100}
            value={(action.params.level as number) || 50}
            onChange={(e) => onChange({ level: parseInt(e.target.value) })}
            style={{ flex: 1, accentColor: theme.accent }}
          />
          <span style={{ fontSize: '12px', color: theme.textBright, fontFamily: 'Consolas, monospace', width: '36px' }}>
            {(action.params.level as number) || 50}%
          </span>
        </div>
      )
    case 'restart_computer':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{padding: '8px 12px', background: '#3d2020', borderRadius: 4, marginBottom: 8, fontSize: 12, color: '#f48771'}}>
            ⚠️ This will restart the computer immediately!
          </div>
        </div>
      )
    case 'shut_down_computer':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{padding: '8px 12px', background: '#3d2020', borderRadius: 4, marginBottom: 8, fontSize: 12, color: '#f48771'}}>
            ⚠️ This will shut down the computer!
          </div>
        </div>
      )
    case 'log_out':
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{padding: '8px 12px', background: '#3d2020', borderRadius: 4, marginBottom: 8, fontSize: 12, color: '#f48771'}}>
            ⚠️ This will log out the current user.
          </div>
        </div>
      )
    case 'toggle_mute':
      return (
        <div style={{padding: 8}}>
          <p style={{color: '#ccc', fontSize: 13, margin: 0}}>Toggle system audio mute/unmute.</p>
          <p style={{color: '#888', fontSize: 12, margin: '4px 0 0'}}>No configuration needed.</p>
        </div>
      )
    case 'start_screen_saver':
      return (
        <div style={{padding: 8}}>
          <p style={{color: '#ccc', fontSize: 13, margin: 0}}>Activate the screen saver.</p>
          <p style={{color: '#888', fontSize: 12, margin: '4px 0 0'}}>No configuration needed.</p>
        </div>
      )
    case 'sleep_screen':
      return (
        <div style={{padding: 8}}>
          <p style={{color: '#ccc', fontSize: 13, margin: 0}}>Turn off the display.</p>
          <p style={{color: '#888', fontSize: 12, margin: '4px 0 0'}}>No configuration needed.</p>
        </div>
      )
    case 'wake_screen':
      return (
        <div style={{padding: 8}}>
          <p style={{color: '#ccc', fontSize: 13, margin: 0}}>Wake the display.</p>
          <p style={{color: '#888', fontSize: 12, margin: '4px 0 0'}}>No configuration needed.</p>
        </div>
      )
    case 'set_dark_mode':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '6px', ...labelStyle, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={action.params?.enabled as boolean ?? false}
              onChange={(e) => onChange({ ...action.params, enabled: e.target.checked })}
              style={{ accentColor: theme.accent }}
            />
            Enable dark mode
          </label>
        </div>
      )
    case 'set_desktop_image':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={labelStyle}>Wallpaper image:</label>
          <PathInput
            value={action.params?.path as string ?? ''}
            onChange={(path) => onChange({ ...action.params, path })}
            mode="image"
          />
        </div>
      )
    case 'play_sound':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={labelStyle}>Sound file (.wav):</label>
          <PathInput
            value={action.params?.path as string ?? ''}
            onChange={(path) => onChange({ ...action.params, path })}
            mode="file"
            filters={[{ name: 'Sound Files', extensions: ['wav', 'mp3', 'ogg'] }, { name: 'All Files', extensions: ['*'] }]}
          />
        </div>
      )
    case 'set_screen_resolution':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={labelStyle}>Width:</label>
          <input
            type="number"
            value={action.params?.width as number ?? 1920}
            onChange={(e) => onChange({ ...action.params, width: parseInt(e.target.value) || 0 })}
            style={{ ...inputStyle, width: '80px' }}
          />
          <label style={labelStyle}>Height:</label>
          <input
            type="number"
            value={action.params?.height as number ?? 1080}
            onChange={(e) => onChange({ ...action.params, height: parseInt(e.target.value) || 0 })}
            style={{ ...inputStyle, width: '80px' }}
          />
        </div>
      )
    case 'set_audio_device':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={labelStyle}>Audio device name:</label>
          <input
            value={action.params?.deviceName as string ?? ''}
            onChange={(e) => onChange({ ...action.params, deviceName: e.target.value })}
            placeholder="Speakers (Realtek Audio)"
            style={{ ...inputStyle, flex: 1 }}
          />
        </div>
      )
    case 'activate_last_app':
      return (
        <div style={{padding: 8}}>
          <p style={{color: '#ccc', fontSize: 13, margin: 0}}>Switch to the previously active application (Alt+Tab).</p>
          <p style={{color: '#888', fontSize: 12, margin: '4px 0 0'}}>No configuration needed.</p>
        </div>
      )
    case 'activate_next_app':
      return (
        <div style={{padding: 8}}>
          <p style={{color: '#ccc', fontSize: 13, margin: 0}}>Cycle to the next application.</p>
          <p style={{color: '#888', fontSize: 12, margin: '4px 0 0'}}>No configuration needed.</p>
        </div>
      )
    case 'hide_all_apps':
      return (
        <div style={{padding: 8}}>
          <p style={{color: '#ccc', fontSize: 13, margin: 0}}>Minimize all windows (Win+D).</p>
          <p style={{color: '#888', fontSize: 12, margin: '4px 0 0'}}>No configuration needed.</p>
        </div>
      )
    case 'quit_all_apps':
      return (
        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <label style={labelStyle}>Comma-separated process names to exclude:</label>
          <input
            value={action.params?.exclusions as string ?? ''}
            onChange={(e) => onChange({ ...action.params, exclusions: e.target.value })}
            placeholder="explorer.exe, svchost.exe"
            style={{ ...inputStyle, flex: 1 }}
          />
        </div>
      )
    case 'quit_other_apps':
      return (
        <div style={{padding: 8}}>
          <p style={{color: '#ccc', fontSize: 13, margin: 0}}>Quit all applications except the current one.</p>
          <p style={{color: '#888', fontSize: 12, margin: '4px 0 0'}}>No configuration needed.</p>
        </div>
      )
    case 'hide_other_apps':
      return (
        <div style={{padding: 8}}>
          <p style={{color: '#ccc', fontSize: 13, margin: 0}}>Minimize all windows except the current one.</p>
          <p style={{color: '#888', fontSize: 12, margin: '4px 0 0'}}>No configuration needed.</p>
        </div>
      )
    case 'show_all_apps':
      return (
        <div style={{padding: 8}}>
          <p style={{color: '#ccc', fontSize: 13, margin: 0}}>Restore all minimized windows.</p>
          <p style={{color: '#888', fontSize: 12, margin: '4px 0 0'}}>No configuration needed.</p>
        </div>
      )
    default:
      return null
  }
}

const labelStyle: React.CSSProperties = { fontSize: '11px', color: theme.textDim }
const inputStyle: React.CSSProperties = { background: theme.bgInput, border: `1px solid ${theme.borderLight}`, borderRadius: theme.radius, padding: '4px 8px', color: theme.textBright, fontSize: '13px' }
const selectStyle: React.CSSProperties = { ...inputStyle }
