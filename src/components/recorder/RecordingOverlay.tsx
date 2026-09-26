import { useState, useEffect } from 'react'
import { theme } from '../../styles/theme'

interface RecordingOverlayProps {
  onStop: () => void
}

export function RecordingOverlay({ onStop }: RecordingOverlayProps) {
  const [elapsed, setElapsed] = useState(0)
  const [blink, setBlink] = useState(true)

  useEffect(() => {
    const timer = setInterval(() => {
      setElapsed(e => e + 1)
      setBlink(b => !b)
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  const mins = Math.floor(elapsed / 60)
  const secs = elapsed % 60
  const timeStr = `${mins}:${secs.toString().padStart(2, '0')}`

  return (
    <div style={{
      position: 'fixed',
      top: '12px',
      left: '50%',
      transform: 'translateX(-50%)',
      display: 'flex',
      alignItems: 'center',
      gap: '10px',
      padding: '8px 16px',
      background: theme.bgPanel,
      border: `1px solid ${theme.error}`,
      borderRadius: '20px',
      zIndex: 9999,
      boxShadow: `0 4px 20px rgba(229, 72, 77, 0.28)`,
    }}>
      <div style={{
        width: '10px',
        height: '10px',
        borderRadius: '50%',
        background: blink ? theme.error : theme.borderLight,
        transition: 'background 0.3s',
      }} />
      <span style={{ color: theme.textBright, fontSize: '13px', fontWeight: 600 }}>
        Recording
      </span>
      <span style={{ color: theme.textDim, fontSize: '12px', fontFamily: 'monospace' }}>
        {timeStr}
      </span>
      <button
        onClick={onStop}
        style={{
          padding: '4px 12px',
          borderRadius: '12px',
          fontSize: '11px',
          fontWeight: 600,
          background: theme.error,
          border: 'none',
          color: 'white',
          cursor: 'pointer',
          marginLeft: '4px',
        }}
      >
        Stop (F9)
      </button>
    </div>
  )
}
