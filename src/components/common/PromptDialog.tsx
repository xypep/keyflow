import { useEffect, useRef, useState } from 'react'
import { Button, Dialog } from '../ui'

interface PromptRequest {
  prompt_id: number
  type: string
  title: string
  message: string
  defaultValue?: string
  items?: unknown[]
}

/**
 * Asks what a macro wants to know: a text, or one of several items. The macro
 * waits for the answer. Macros run at the same time, further requests queue up.
 */
export function PromptDialog() {
  const [requests, setRequests] = useState<PromptRequest[]>([])

  useEffect(() => window.keyflow?.engine.onEvent((event, data) => {
    if (event === 'prompt_request') {
      setRequests((all) => [...all, data as PromptRequest])
    } else if (event === 'prompt_closed') {
      // The macro was stopped
      const { prompt_id } = data as PromptRequest
      setRequests((all) => all.filter((r) => r.prompt_id !== prompt_id))
    }
  }), [])

  const request = requests[0]
  if (!request) return null
  return (
    <Prompt
      key={request.prompt_id}
      request={request}
      onAnswer={(value, cancelled) => {
        void window.keyflow.engine.call('prompt_response', { prompt_id: request.prompt_id, value, cancelled })
        setRequests((all) => all.filter((r) => r !== request))
      }}
    />
  )
}

function Prompt({ request, onAnswer }: { request: PromptRequest; onAnswer: (value: string, cancelled: boolean) => void }) {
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
