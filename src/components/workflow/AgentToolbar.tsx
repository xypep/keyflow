import { useAgentStore } from '../../store/agentStore'
import { theme } from '../../styles/theme'

export function AgentToolbar() {
  const status = useAgentStore(s => s.status)
  const metrics = useAgentStore(s => s.metrics)
  const error = useAgentStore(s => s.error)
  const startAgent = useAgentStore(s => s.startAgent)
  const pauseAgent = useAgentStore(s => s.pauseAgent)
  const resumeAgent = useAgentStore(s => s.resumeAgent)
  const resetAgent = useAgentStore(s => s.resetAgent)
  const saveWeights = useAgentStore(s => s.saveWeights)
  const loadWeights = useAgentStore(s => s.loadWeights)
  const nodes = useAgentStore(s => s.nodes)

  const hasNNNodes = nodes.some(n =>
    ['dense_layer', 'conv_layer', 'output_layer'].includes(n.type)
  )

  if (!hasNNNodes) return null

  const isRunning = status === 'running'
  const isPaused = status === 'paused'
  const isIdle = status === 'idle' || status === 'stopped'

  const handleSaveWeights = async () => {
    const result = await window.keyflow.dialog.saveFile({
      title: 'Save Weights',
      filters: [{ name: 'KeyFlow Weights', extensions: ['keyflow-weights'] }],
    })
    if (!result.cancelled) {
      saveWeights(result.path)
    }
  }

  const handleLoadWeights = async () => {
    const result = await window.keyflow.dialog.openFile({
      title: 'Load Weights',
      filters: [{ name: 'KeyFlow Weights', extensions: ['keyflow-weights'] }],
    })
    if (!result.cancelled) {
      loadWeights(result.path)
    }
  }

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: '8px',
      padding: '4px 12px',
      borderBottom: `1px solid ${theme.border}`,
      background: theme.bgToolbar,
      fontSize: '12px',
      flexShrink: 0,
    }}>
      {/* Control buttons */}
      {isIdle && (
        <AgentBtn label="▶ Start" accent onClick={startAgent} />
      )}
      {isRunning && (
        <AgentBtn label="⏸ Pause" onClick={pauseAgent} />
      )}
      {isPaused && (
        <AgentBtn label="▶ Resume" accent onClick={resumeAgent} />
      )}
      {(isRunning || isPaused) && (
        <AgentBtn label="⏹ Reset" onClick={resetAgent} />
      )}

      {/* Divider */}
      <div style={{ width: '1px', height: '20px', background: theme.border }} />

      {/* Metrics */}
      <MetricBadge label="Ep" value={metrics.episode} />
      <MetricBadge label="Reward" value={metrics.reward.toFixed(2)} />
      <MetricBadge label="Loss" value={metrics.loss.toFixed(4)} />
      <MetricBadge label="ε" value={metrics.epsilon.toFixed(3)} />

      <div style={{ flex: 1 }} />

      {/* Error indicator */}
      {error && (
        <span style={{ fontSize: '11px', color: theme.error, maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {error}
        </span>
      )}

      {/* Save/Load */}
      <AgentBtn label="Save" onClick={handleSaveWeights} small />
      <AgentBtn label="Load" onClick={handleLoadWeights} small />
    </div>
  )
}

function AgentBtn({ label, accent, small, onClick, disabled }: {
  label: string
  accent?: boolean
  small?: boolean
  onClick?: () => void
  disabled?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        padding: small ? '2px 8px' : '3px 10px',
        borderRadius: theme.radius,
        fontSize: small ? '10px' : '11px',
        background: accent ? theme.accent : 'transparent',
        color: accent ? 'white' : theme.textDim,
        border: `1px solid ${accent ? theme.accent : theme.border}`,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : 1,
      }}
      onMouseEnter={e => { if (!accent && !disabled) e.currentTarget.style.background = theme.bgHover }}
      onMouseLeave={e => { if (!accent && !disabled) e.currentTarget.style.background = 'transparent' }}
    >
      {label}
    </button>
  )
}

function MetricBadge({ label, value }: { label: string; value: string | number }) {
  return (
    <span style={{
      fontSize: '10px',
      color: theme.textDim,
      fontFamily: 'Consolas, monospace',
    }}>
      <span style={{ color: theme.textMuted }}>{label}:</span>{' '}
      <span style={{ color: theme.textBright }}>{value}</span>
    </span>
  )
}
