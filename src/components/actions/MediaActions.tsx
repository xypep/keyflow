import { MacroAction } from '../../store/macroStore'
import { theme } from '../../styles/theme'
import { infoStyle } from './styles'

interface ActionConfigProps {
  action: MacroAction
  onChange: (params: Record<string, unknown>) => void
}

export function MediaActionConfig({ action, onChange }: ActionConfigProps) {
  switch (action.type) {
    case 'media_play_pause':
      return (
        <div style={infoStyle}>
          <p>This action simulates the media Play/Pause key press.</p>
          <p style={{ color: theme.textMuted, fontSize: '12px' }}>No configuration needed.</p>
        </div>
      )
    case 'media_next_track':
      return (
        <div style={infoStyle}>
          <p>This action simulates the media Next Track key press.</p>
          <p style={{ color: theme.textMuted, fontSize: '12px' }}>No configuration needed.</p>
        </div>
      )
    case 'media_prev_track':
      return (
        <div style={infoStyle}>
          <p>This action simulates the media Previous Track key press.</p>
          <p style={{ color: theme.textMuted, fontSize: '12px' }}>No configuration needed.</p>
        </div>
      )
    case 'media_stop':
      return (
        <div style={infoStyle}>
          <p>This action simulates the media Stop key press.</p>
          <p style={{ color: theme.textMuted, fontSize: '12px' }}>No configuration needed.</p>
        </div>
      )
    default:
      return null
  }
}
