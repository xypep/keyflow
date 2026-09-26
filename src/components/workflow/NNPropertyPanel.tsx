import { theme } from '../../styles/theme'
import { useAgentStore, getNodeDef, NN_CATEGORY_COLORS } from '../../store/agentStore'

export function NNPropertyPanel() {
  const selectedNodeId = useAgentStore(s => s.selectedNodeId)
  const nodes = useAgentStore(s => s.nodes)
  const updateNodeParams = useAgentStore(s => s.updateNodeParams)
  const removeNode = useAgentStore(s => s.removeNode)

  const node = nodes.find(n => n.id === selectedNodeId)
  if (!node) return null

  const def = getNodeDef(node.type)
  if (!def) return null

  const color = NN_CATEGORY_COLORS[def.category]

  const setParam = (key: string, value: unknown) => {
    updateNodeParams(node.id, { [key]: value })
  }

  return (
    <div style={{
      width: '220px',
      borderLeft: `1px solid ${theme.border}`,
      background: theme.bgSidebar,
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      flexShrink: 0,
    }}>
      {/* Header */}
      <div style={{
        padding: '10px 12px',
        borderBottom: `1px solid ${theme.border}`,
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
      }}>
        <div style={{
          width: '8px', height: '8px', borderRadius: '2px',
          background: color,
        }} />
        <span style={{ fontSize: '13px', fontWeight: 500, color: theme.textBright, flex: 1 }}>
          {def.name}
        </span>
        <button
          onClick={() => removeNode(node.id)}
          style={{
            background: 'transparent',
            border: 'none',
            color: theme.error,
            cursor: 'pointer',
            fontSize: '14px',
            padding: '2px 4px',
          }}
          title="Delete node"
        >
          ×
        </button>
      </div>

      {/* Params */}
      <div style={{
        flex: 1,
        overflowY: 'auto',
        padding: '8px 12px',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
      }}>
        {Object.entries(def.defaultParams).map(([key, defaultVal]) => (
          <ParamField
            key={key}
            label={key}
            value={node.params[key] ?? defaultVal}
            defaultValue={defaultVal}
            onChange={(v) => setParam(key, v)}
          />
        ))}
      </div>

      {/* Ports info */}
      <div style={{
        padding: '8px 12px',
        borderTop: `1px solid ${theme.border}`,
        fontSize: '10px',
        color: theme.textDim,
      }}>
        {def.inputs.length > 0 && (
          <div>In: {def.inputs.map(p => p.name).join(', ')}</div>
        )}
        {def.outputs.length > 0 && (
          <div>Out: {def.outputs.map(p => p.name).join(', ')}</div>
        )}
      </div>
    </div>
  )
}

function ParamField({
  label, value, defaultValue, onChange,
}: {
  label: string
  value: unknown
  defaultValue: unknown
  onChange: (v: unknown) => void
}) {
  const formatLabel = (s: string) => s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())

  // Activation dropdown
  if (label === 'activation') {
    return (
      <div>
        <label style={labelStyle}>{formatLabel(label)}</label>
        <select
          value={String(value)}
          onChange={e => onChange(e.target.value)}
          style={inputStyle}
        >
          <option value="relu">ReLU</option>
          <option value="sigmoid">Sigmoid</option>
          <option value="tanh">Tanh</option>
          <option value="softmax">Softmax</option>
          <option value="none">None</option>
        </select>
      </div>
    )
  }

  // Optimizer dropdown
  if (label === 'optimizer') {
    return (
      <div>
        <label style={labelStyle}>{formatLabel(label)}</label>
        <select
          value={String(value)}
          onChange={e => onChange(e.target.value)}
          style={inputStyle}
        >
          <option value="adam">Adam</option>
          <option value="sgd">SGD</option>
        </select>
      </div>
    )
  }

  // Strategy dropdown
  if (label === 'strategy') {
    return (
      <div>
        <label style={labelStyle}>{formatLabel(label)}</label>
        <select
          value={String(value)}
          onChange={e => onChange(e.target.value)}
          style={inputStyle}
        >
          <option value="epsilon_greedy">Epsilon Greedy</option>
          <option value="greedy">Greedy</option>
          <option value="softmax">Softmax</option>
        </select>
      </div>
    )
  }

  // Button dropdown
  if (label === 'button') {
    return (
      <div>
        <label style={labelStyle}>{formatLabel(label)}</label>
        <select
          value={String(value)}
          onChange={e => onChange(e.target.value)}
          style={inputStyle}
        >
          <option value="left">Left</option>
          <option value="right">Right</option>
          <option value="double">Double</option>
        </select>
      </div>
    )
  }

  // Range dropdown
  if (label === 'range') {
    return (
      <div>
        <label style={labelStyle}>{formatLabel(label)}</label>
        <select
          value={String(value)}
          onChange={e => onChange(e.target.value)}
          style={inputStyle}
        >
          <option value="0_1">[0, 1]</option>
          <option value="-1_1">[-1, 1]</option>
        </select>
      </div>
    )
  }

  // Boolean
  if (typeof defaultValue === 'boolean') {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
        <input
          type="checkbox"
          checked={Boolean(value)}
          onChange={e => onChange(e.target.checked)}
          style={{ accentColor: theme.accent }}
        />
        <label style={{ ...labelStyle, marginBottom: 0 }}>{formatLabel(label)}</label>
      </div>
    )
  }

  // Number
  if (typeof defaultValue === 'number') {
    return (
      <div>
        <label style={labelStyle}>{formatLabel(label)}</label>
        <input
          type="number"
          value={Number(value)}
          onChange={e => onChange(parseFloat(e.target.value) || 0)}
          step={defaultValue < 1 ? 0.001 : 1}
          style={inputStyle}
        />
      </div>
    )
  }

  // String
  if (typeof defaultValue === 'string') {
    return (
      <div>
        <label style={labelStyle}>{formatLabel(label)}</label>
        <input
          type="text"
          value={String(value)}
          onChange={e => onChange(e.target.value)}
          style={inputStyle}
        />
      </div>
    )
  }

  // Array/Object — JSON textarea
  if (Array.isArray(defaultValue) || typeof defaultValue === 'object') {
    return (
      <div>
        <label style={labelStyle}>{formatLabel(label)}</label>
        <textarea
          value={JSON.stringify(value, null, 1)}
          onChange={e => {
            try {
              onChange(JSON.parse(e.target.value))
            } catch {}
          }}
          rows={3}
          style={{
            ...inputStyle,
            fontFamily: 'Consolas, monospace',
            fontSize: '10px',
            resize: 'vertical',
          }}
        />
      </div>
    )
  }

  return null
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  fontSize: '10px',
  color: theme.textDim,
  marginBottom: '2px',
  textTransform: 'capitalize',
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '4px 6px',
  fontSize: '11px',
  background: theme.bgInput,
  border: `1px solid ${theme.border}`,
  borderRadius: theme.radius,
  color: theme.textBright,
  outline: 'none',
  boxSizing: 'border-box',
}
