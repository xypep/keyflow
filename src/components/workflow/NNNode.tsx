import { memo, useCallback } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { theme } from '../../styles/theme'
import {
  getNodeDef, NN_CATEGORY_COLORS, PORT_COLORS,
  type NNNodeCategory, type PortDef,
} from '../../store/agentStore'

interface NNNodeData {
  nnType: string
  params: Record<string, unknown>
  selected?: boolean
  activationValue?: number
  [key: string]: unknown
}

function NNNodeComponent({ data, selected }: NodeProps) {
  const d = data as unknown as NNNodeData
  const def = getNodeDef(d.nnType)
  if (!def) return null

  const categoryColor = NN_CATEGORY_COLORS[def.category]

  return (
    <div style={{
      background: theme.bgPanel,
      border: `1px solid ${selected ? categoryColor : theme.border}`,
      borderLeft: `3px solid ${categoryColor}`,
      borderRadius: theme.radius,
      minWidth: '160px',
      maxWidth: '220px',
      fontSize: '12px',
      position: 'relative',
    }}>
      {/* Input handles */}
      {def.inputs.length > 0 ? def.inputs.map((port, i) => (
        <Handle
          key={port.id}
          type="target"
          position={Position.Left}
          id={port.id}
          style={{
            ...handleStyle,
            top: `${((i + 1) / (def.inputs.length + 1)) * 100}%`,
            background: PORT_COLORS[port.type] || theme.borderLight,
          }}
          title={port.name}
        />
      )) : (
        <Handle
          type="target"
          position={Position.Left}
          id="in"
          style={{ ...handleStyle, top: '50%', background: theme.borderLight }}
          title="Input"
        />
      )}

      {/* Header */}
      <div style={{
        padding: '6px 10px',
        borderBottom: `1px solid ${theme.border}`,
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
      }}>
        <div style={{
          width: '6px',
          height: '6px',
          borderRadius: '50%',
          background: categoryColor,
          flexShrink: 0,
        }} />
        <span style={{
          fontWeight: 500,
          color: theme.textBright,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}>
          {def.name}
        </span>
      </div>

      {/* Params summary */}
      <div style={{
        padding: '4px 10px 6px',
        color: theme.textDim,
        fontSize: '10px',
        lineHeight: '14px',
      }}>
        {renderParamsSummary(def.type, d.params)}
      </div>

      {/* Activation badge during training */}
      {d.activationValue !== undefined && (
        <div style={{
          position: 'absolute',
          top: '-8px',
          right: '-8px',
          background: theme.accent,
          color: 'white',
          fontSize: '9px',
          padding: '1px 4px',
          borderRadius: '4px',
          fontFamily: 'Consolas, monospace',
        }}>
          {d.activationValue.toFixed(2)}
        </div>
      )}

      {/* Output handles */}
      {def.outputs.length > 0 ? def.outputs.map((port, i) => (
        <Handle
          key={port.id}
          type="source"
          position={Position.Right}
          id={port.id}
          style={{
            ...handleStyle,
            top: `${((i + 1) / (def.outputs.length + 1)) * 100}%`,
            background: PORT_COLORS[port.type] || theme.borderLight,
          }}
          title={port.name}
        />
      )) : (
        <Handle
          type="source"
          position={Position.Right}
          id="out"
          style={{ ...handleStyle, top: '50%', background: theme.borderLight }}
          title="Output"
        />
      )}
    </div>
  )
}

function renderParamsSummary(type: string, params: Record<string, unknown>): string {
  switch (type) {
    case 'screen_capture':
      return `${params.width}x${params.height} @ ${params.interval_ms}ms`
    case 'dense_layer':
      return `${params.neurons} neurons, ${params.activation}`
    case 'conv_layer':
      return `${params.filters}f, ${params.kernel_size}x${params.kernel_size}, ${params.activation}`
    case 'output_layer':
      return `${params.size} actions`
    case 'dropout_layer':
      return `rate: ${params.rate}`
    case 'resize':
      return `${params.width}x${params.height}`
    case 'training_config':
      return `lr=${params.lr}, γ=${params.gamma}`
    case 'replay_buffer':
      return `capacity: ${params.capacity}`
    case 'policy_node':
      return `${params.strategy}`
    case 'ocr_reader':
      return `${params.width}x${params.height}`
    case 'goal_node':
      return `"${(params.text as string || '').slice(0, 30)}"`
    case 'delta_reward':
      return 'Δ value'
    case 'binary_reward':
      return `${params.above ? '>' : '<'} ${params.threshold}`
    case 'custom_reward':
      return `scale=${params.scale}`
    case 'manual_input': {
      const s = params.samples as unknown[]
      return `${s?.length || 0} samples`
    }
    case 'activation_fn':
      return `${params.activation}`
    default:
      return ''
  }
}

const handleStyle: React.CSSProperties = {
  width: '10px',
  height: '10px',
  border: `2px solid ${theme.bgPanel}`,
  borderRadius: '50%',
}

export const NNNode = memo(NNNodeComponent)
