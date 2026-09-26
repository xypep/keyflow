import { useState, useEffect, useCallback, useRef } from 'react'
import { theme } from '../../styles/theme'

interface PromptRequest {
  type: string
  title: string
  message: string
  defaultValue?: string
  variable?: string
}

/**
 * PromptDialog listens for prompt_request engine events (forwarded from Electron main)
 * and shows a modal input dialog. When the user submits or cancels, it calls
 * engine:call('prompt_response', { value, cancelled }) to unblock the Rust executor.
 */
export function PromptDialog() {
  const [request, setRequest] = useState<PromptRequest | null>(null)
  const [value, setValue] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!window.keyflow) return

    const unsubscribe = window.keyflow.engine.onEvent((event, data) => {
      if (event === 'prompt_request') {
        const d = data as PromptRequest
        setRequest(d)
        setValue(d.defaultValue || '')
      }
    })

    return unsubscribe
  }, [])

  // Auto-focus input when dialog opens
  useEffect(() => {
    if (request && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [request])

  const submit = useCallback(() => {
    if (!request) return
    window.keyflow?.engine.call('prompt_response', { value, cancelled: false })
    setRequest(null)
    setValue('')
  }, [request, value])

  const cancel = useCallback(() => {
    window.keyflow?.engine.call('prompt_response', { value: '', cancelled: true })
    setRequest(null)
    setValue('')
  }, [])

  if (!request) return null

  return (
    <div style={overlayStyle} onClick={cancel}>
      <div style={dialogStyle} onClick={(e) => e.stopPropagation()}>
        <div style={titleBarStyle}>
          <span style={{ fontWeight: 600 }}>{request.title || 'Input'}</span>
          <button onClick={cancel} style={closeButtonStyle}>&times;</button>
        </div>

        {request.message && (
          <div style={messageStyle}>{request.message}</div>
        )}

        <input
          ref={inputRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') submit()
            if (e.key === 'Escape') cancel()
          }}
          style={inputStyle}
          placeholder="Enter a value..."
        />

        <div style={buttonRowStyle}>
          <button onClick={cancel} style={cancelButtonStyle}>Cancel</button>
          <button onClick={submit} style={submitButtonStyle}>OK</button>
        </div>
      </div>
    </div>
  )
}

const overlayStyle: React.CSSProperties = {
  position: 'fixed',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  background: 'rgba(0,0,0,0.5)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 10000,
}

const dialogStyle: React.CSSProperties = {
  background: theme.bgPanel,
  border: `1px solid ${theme.border}`,
  borderRadius: theme.radiusLg,
  width: 400,
  maxWidth: '90vw',
  boxShadow: '0 8px 32px rgba(0,0,0,0.5)',
  overflow: 'hidden',
}

const titleBarStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '12px 16px',
  background: theme.bgToolbar,
  borderBottom: `1px solid ${theme.border}`,
  color: theme.textBright,
  fontSize: 14,
}

const closeButtonStyle: React.CSSProperties = {
  background: 'none',
  border: 'none',
  color: theme.textDim,
  fontSize: 20,
  cursor: 'pointer',
  padding: '0 4px',
  lineHeight: 1,
}

const messageStyle: React.CSSProperties = {
  padding: '12px 16px 0',
  color: theme.text,
  fontSize: 13,
}

const inputStyle: React.CSSProperties = {
  display: 'block',
  width: 'calc(100% - 32px)',
  margin: '12px 16px',
  padding: '8px 10px',
  background: theme.bgInput,
  border: `1px solid ${theme.borderLight}`,
  borderRadius: theme.radius,
  color: theme.textBright,
  fontSize: 13,
  outline: 'none',
}

const buttonRowStyle: React.CSSProperties = {
  display: 'flex',
  justifyContent: 'flex-end',
  gap: 8,
  padding: '0 16px 14px',
}

const cancelButtonStyle: React.CSSProperties = {
  padding: '6px 16px',
  background: theme.bgInput,
  border: `1px solid ${theme.borderLight}`,
  borderRadius: theme.radius,
  color: theme.text,
  fontSize: 12,
  cursor: 'pointer',
}

const submitButtonStyle: React.CSSProperties = {
  padding: '6px 16px',
  background: theme.accent,
  border: 'none',
  borderRadius: theme.radius,
  color: '#fff',
  fontSize: 12,
  cursor: 'pointer',
}
