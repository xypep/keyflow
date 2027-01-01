import { useState, useEffect, useCallback, useRef } from 'react'
import { theme } from '../../styles/theme'

interface PromptRequest {
  prompt_id: number
  type: string
  title: string
  message: string
  defaultValue?: string
  variable?: string
  items?: unknown[]
}

/**
 * PromptDialog listens for prompt_request engine events and shows a modal
 * dialog with an input field, or with one button per item. When the user submits or cancels, it calls
 * engine.call('prompt_response', ...) to unblock the Rust executor. Macros run at
 * the same time, so further requests wait in a queue.
 */
export function PromptDialog() {
  const [requests, setRequests] = useState<PromptRequest[]>([])
  const request = requests[0] ?? null
  const [value, setValue] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!window.keyflow) return

    const unsubscribe = window.keyflow.engine.onEvent((event, data) => {
      if (event === 'prompt_request') {
        setRequests((all) => [...all, data as PromptRequest])
      } else if (event === 'prompt_closed') {
        // The macro was stopped
        const { prompt_id } = data as PromptRequest
        setRequests((all) => all.filter((r) => r.prompt_id !== prompt_id))
      }
    })

    return unsubscribe
  }, [])

  useEffect(() => {
    setValue(request?.defaultValue || '')
  }, [request])

  // Auto-focus input when dialog opens
  useEffect(() => {
    if (request && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [request])

  const answer = useCallback((value: string, cancelled: boolean) => {
    if (!request) return
    window.keyflow?.engine.call('prompt_response', { prompt_id: request.prompt_id, value, cancelled })
    setRequests((all) => all.filter((r) => r !== request))
  }, [request])
  const items = request?.type === 'list' ? (request.items ?? []).map(String) : null
  const submit = () => answer(value, false)
  const cancel = () => answer('', true)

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

        {items ? (
          <div style={listStyle} onKeyDown={(e) => { if (e.key === 'Escape') cancel() }}>
            {items.map((item, i) => (
              <button key={i} autoFocus={i === 0} onClick={() => answer(item, false)} style={itemStyle}>{item}</button>
            ))}
          </div>
        ) : (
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
        )}

        <div style={buttonRowStyle}>
          <button onClick={cancel} style={cancelButtonStyle}>Cancel</button>
          {!items && <button onClick={submit} style={submitButtonStyle}>OK</button>}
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

const listStyle: React.CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  maxHeight: '50vh',
  overflowY: 'auto',
  padding: '12px 16px',
}

const itemStyle: React.CSSProperties = {
  padding: '8px 10px',
  textAlign: 'left',
  background: theme.bgInput,
  border: `1px solid ${theme.borderLight}`,
  borderRadius: theme.radius,
  color: theme.textBright,
  fontSize: 13,
  cursor: 'pointer',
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
