import { theme } from '../../styles/theme'

interface ModeToggleProps {
  mode: 'sandbox' | 'live'
  onChange: (mode: 'sandbox' | 'live') => void
  disabled?: boolean
}

export function ModeToggle({ mode, onChange, disabled }: ModeToggleProps) {
  return (
    <div style={{
      display: 'flex',
      gap: '2px',
      padding: '2px',
      background: theme.bgInput,
      borderRadius: theme.radius,
    }}>
      <button
        disabled={disabled}
        onClick={() => onChange('sandbox')}
        style={{
          padding: '3px 10px',
          fontSize: '11px',
          fontWeight: 500,
          borderRadius: '3px',
          border: 'none',
          cursor: disabled ? 'not-allowed' : 'pointer',
          background: mode === 'sandbox' ? theme.warning : 'transparent',
          color: mode === 'sandbox' ? '#FFFFFF' : theme.textDim,
          opacity: disabled ? 0.5 : 1,
        }}
      >
        Sandbox
      </button>
      <button
        disabled={disabled}
        onClick={() => onChange('live')}
        style={{
          padding: '3px 10px',
          fontSize: '11px',
          fontWeight: 500,
          borderRadius: '3px',
          border: 'none',
          cursor: disabled ? 'not-allowed' : 'pointer',
          background: mode === 'live' ? theme.success : 'transparent',
          color: mode === 'live' ? '#FFFFFF' : theme.textDim,
          opacity: disabled ? 0.5 : 1,
        }}
      >
        Live
      </button>
    </div>
  )
}
