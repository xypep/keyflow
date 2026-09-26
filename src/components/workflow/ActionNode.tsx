import { memo } from 'react'
import { Handle, Position, type NodeProps } from '@xyflow/react'
import { theme } from '../../styles/theme'
import { getActionMeta, getCategoryColor, ActionType } from '../../models/action'

interface ActionNodeData {
  label: string
  actionType: string
  summary: string
  index: number
  isContainer: boolean
  branchLabel?: string  // "Then", "Else", "Catch", etc.
  [key: string]: unknown
}

const CONTAINER_ACTIONS = new Set([
  'if_then_else', 'repeat', 'while_loop', 'until_loop',
  'for_each', 'try_catch', 'group', 'switch_case',
])

function ActionNodeComponent({ data, selected }: NodeProps) {
  const nodeData = data as unknown as ActionNodeData
  const meta = getActionMeta(nodeData.actionType as ActionType)
  const categoryColor = meta ? getCategoryColor(meta.category) : theme.textDim
  const isContainer = CONTAINER_ACTIONS.has(nodeData.actionType)

  return (
    <div style={{
      background: theme.bgPanel,
      border: `1px solid ${selected ? theme.borderFocus : theme.border}`,
      borderLeft: `3px solid ${categoryColor}`,
      borderRadius: theme.radius,
      padding: '8px 12px',
      minWidth: '200px',
      maxWidth: '220px',
      cursor: 'grab',
    }}>
      <Handle type="target" position={Position.Top} style={handleStyle} />

      {/* Branch label (for then/else/catch sub-nodes) */}
      {nodeData.branchLabel && (
        <div style={{
          fontSize: '9px',
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.5px',
          color: nodeData.branchLabel === 'Else' || nodeData.branchLabel === 'Catch'
            ? theme.warning : theme.success,
          marginBottom: '2px',
        }}>
          {nodeData.branchLabel}
        </div>
      )}

      {/* Index + Name */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
      }}>
        <span style={{
          fontSize: '9px',
          color: theme.textMuted,
          fontFamily: 'Consolas, monospace',
        }}>
          {nodeData.index + 1}.
        </span>
        <span style={{
          fontSize: '12px',
          fontWeight: 500,
          color: theme.textBright,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}>
          {meta?.name || nodeData.actionType}
        </span>
      </div>

      {/* Summary */}
      {nodeData.summary && (
        <div style={{
          fontSize: '10px',
          color: theme.textDim,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          marginTop: '2px',
        }}>
          {nodeData.summary}
        </div>
      )}

      {/* Output handles */}
      {isContainer && nodeData.actionType === 'if_then_else' ? (
        <>
          <Handle type="source" position={Position.Bottom} id="then" style={{ ...handleStyle, left: '30%' }} />
          <Handle type="source" position={Position.Bottom} id="else" style={{ ...handleStyle, left: '70%' }} />
        </>
      ) : isContainer && nodeData.actionType === 'try_catch' ? (
        <>
          <Handle type="source" position={Position.Bottom} id="try" style={{ ...handleStyle, left: '30%' }} />
          <Handle type="source" position={Position.Bottom} id="catch" style={{ ...handleStyle, left: '70%' }} />
        </>
      ) : (
        <Handle type="source" position={Position.Bottom} style={handleStyle} />
      )}
    </div>
  )
}

const handleStyle: React.CSSProperties = {
  width: '8px',
  height: '8px',
  background: theme.borderLight,
  border: `1px solid ${theme.border}`,
}

export const ActionNode = memo(ActionNodeComponent)
