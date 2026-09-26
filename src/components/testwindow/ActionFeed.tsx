import { useRef, useEffect } from 'react'
import { theme } from '../../styles/theme'
import type { TestAction } from '../../store/testStore'

interface ActionFeedProps {
  actions: TestAction[]
  mode: 'sandbox' | 'live'
}

const statusColors: Record<string, string> = {
  pending: theme.textMuted,
  success: theme.success,
  error: theme.error,
  cancelled: theme.warning,
}

export function ActionFeed({ actions, mode }: ActionFeedProps) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [actions.length])

  if (actions.length === 0) {
    return (
      <div style={{
        padding: '24px',
        textAlign: 'center',
        color: theme.textMuted,
        fontSize: '12px',
        fontStyle: 'italic',
      }}>
        {mode === 'sandbox'
          ? 'Waiting... Actions will appear here (not executed on system)'
          : 'Waiting... Actions will appear here as they execute'}
      </div>
    )
  }

  return (
    <div style={{ overflowY: 'auto', flex: 1 }}>
      {actions.map((action, i) => {
        const prevTs = i > 0 ? actions[i - 1].timestampMs : 0
        const delay = i > 0 ? action.timestampMs - prevTs : 0

        return (
          <div key={action.index} style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '4px 12px',
            borderBottom: `1px solid ${theme.border}`,
            fontSize: '11px',
          }}>
            {/* Status dot */}
            <div style={{
              width: '7px',
              height: '7px',
              borderRadius: '50%',
              background: statusColors[action.status] || theme.textMuted,
              flexShrink: 0,
            }} />

            {/* Index */}
            <span style={{
              color: theme.textMuted,
              width: '24px',
              textAlign: 'right',
              fontFamily: 'monospace',
              fontSize: '10px',
            }}>
              {action.index}
            </span>

            {/* Description */}
            <span style={{
              flex: 1,
              color: action.status === 'error' ? theme.error : theme.text,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}>
              {action.description}
            </span>

            {/* Delay from previous */}
            {delay > 0 && (
              <span style={{
                color: theme.textMuted,
                fontSize: '10px',
                fontFamily: 'monospace',
              }}>
                +{delay >= 1000 ? `${(delay / 1000).toFixed(1)}s` : `${delay}ms`}
              </span>
            )}

            {/* Duration */}
            {action.durationMs !== undefined && (
              <span style={{
                color: theme.textDim,
                fontSize: '10px',
                fontFamily: 'monospace',
                width: '50px',
                textAlign: 'right',
              }}>
                {action.durationMs}ms
              </span>
            )}

            {/* Error message */}
            {action.error && (
              <span style={{
                color: theme.error,
                fontSize: '10px',
                maxWidth: '150px',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={action.error}
              >
                {action.error}
              </span>
            )}
          </div>
        )
      })}
      <div ref={bottomRef} />
    </div>
  )
}
