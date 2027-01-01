import { useEffect, useRef, useState } from 'react'
import { Button, Dialog } from '../ui'

interface PromptRequest {
  arrived: number
  prompt_id: number
  type: string
  title: string
  message: string
  defaultValue?: string
  items?: unknown[]
  timeoutSeconds?: number
}

/**
 * Asks what a macro wants to know: a text, one of several items or a yes. The macro
 * waits for the answer. Macros run at the same time, further requests queue up.
 */
export function PromptDialog() {
  const [requests, setRequests] = useState<PromptRequest[]>([])

  useEffect(() => window.keyflow?.engine.onEvent((event, data) => {
    if (event === 'prompt_request') {
      setRequests((all) => [...all, { ...(data as PromptRequest), arrived: Date.now() }])
    } else if (event === 'prompt_closed') {
      // The macro was stopped
      const { prompt_id } = data as PromptRequest
      setRequests((all) => all.filter((r) => r.prompt_id !== prompt_id))
    }
  }), [])

  const request = requests[0]
  if (!request) return null
  const Content = request.type === 'approval' ? Approval : Prompt
  return (
    <Content
      key={request.prompt_id}
      request={request}
      onAnswer={(value, cancelled) => {
        void window.keyflow.engine.call('prompt_response', { prompt_id: request.prompt_id, value, cancelled })
        setRequests((all) => all.filter((r) => r !== request))
      }}
    />
  )
}

interface PromptProps {
  request: PromptRequest
  onAnswer: (value: string, cancelled: boolean) => void
}

/** The engine watches the time, the seconds here are only for the eye. */
function Approval({ request, onAnswer }: PromptProps) {
  // The dialog can come up in the middle of typing, a key must not approve
  const text = useRef<HTMLDivElement>(null)
  const limit = request.timeoutSeconds ?? 0
  const left = () => Math.max(0, Math.ceil(limit - (Date.now() - request.arrived) / 1000))
  const [seconds, setSeconds] = useState(left)
  useEffect(() => {
    if (!limit) return
    const timer = setInterval(() => setSeconds(left()), 250)
    return () => clearInterval(timer)
  }, [])
  const reject = () => onAnswer('rejected', false)
  return (
    <Dialog
      title={request.title || 'Approval'}
      focus={text}
      onClose={reject}
      footer={<><Button onClick={reject}>Reject</Button><Button variant="primary" icon="check" onClick={() => onAnswer('approved', false)}>Approve</Button></>}
    >
      <div ref={text} tabIndex={-1} className="prompt-approval">
        {request.message && <p className="prompt-message">{request.message}</p>}
        {limit > 0 && <p className="t-xs t-muted">Rejected automatically in {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</p>}
      </div>
    </Dialog>
  )
}

function Prompt({ request, onAnswer }: PromptProps) {
  const [value, setValue] = useState(request.defaultValue ?? '')
  const input = useRef<HTMLInputElement>(null)
  const items = request.type === 'list' ? (request.items ?? []).map(String) : null
  const cancel = () => onAnswer('', true)
  useEffect(() => { input.current?.select() }, [])
  return (
    <Dialog
      title={request.title || 'Input'}
      description={request.message}
      onClose={cancel}
      footer={<><Button onClick={cancel}>Cancel</Button>{!items && <Button variant="primary" onClick={() => onAnswer(value, false)}>OK</Button>}</>}
    >
      {items ? (
        <div className="prompt-items">{items.map((item, i) => <Button key={i} onClick={() => onAnswer(item, false)}>{item}</Button>)}</div>
      ) : (
        <input
          ref={input}
          className="input"
          aria-label={request.message || request.title || 'Input'}
          placeholder="Enter a value…"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') onAnswer(value, false) }}
        />
      )}
    </Dialog>
  )
}
