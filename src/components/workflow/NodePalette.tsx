import { useState } from 'react'
import { theme } from '../../styles/theme'
import {
  NN_NODE_DEFS, NN_CATEGORY_COLORS,
  type NNNodeCategory, type NNNodeDef,
} from '../../store/agentStore'

interface NodePaletteProps {
  onAddNode: (type: string, position: { x: number; y: number }) => void
}

const CATEGORIES: { key: NNNodeCategory; label: string }[] = [
  { key: 'input', label: 'Input' },
  { key: 'processing', label: 'Processing' },
  { key: 'neural_network', label: 'Neural Network' },
  { key: 'reward', label: 'Reward' },
  { key: 'training', label: 'Training' },
  { key: 'action', label: 'Action' },
  { key: 'monitor', label: 'Monitor' },
]

export function NodePalette({ onAddNode }: NodePaletteProps) {
  const [search, setSearch] = useState('')
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})

  const filtered = search
    ? NN_NODE_DEFS.filter(d => d.name.toLowerCase().includes(search.toLowerCase()))
    : NN_NODE_DEFS

  const toggleCategory = (key: string) => {
    setCollapsed(c => ({ ...c, [key]: !c[key] }))
  }

  const handleDragStart = (e: React.DragEvent, nodeType: string) => {
    e.dataTransfer.setData('application/keyflow-nn-node', nodeType)
    e.dataTransfer.effectAllowed = 'move'
  }

  return (
    <div style={{
      width: '180px',
      borderRight: `1px solid ${theme.border}`,
      background: theme.bgSidebar,
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      flexShrink: 0,
    }}>
      {/* Search */}
      <div style={{ padding: '8px' }}>
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search nodes..."
          style={{
            width: '100%',
            padding: '4px 8px',
            fontSize: '11px',
            background: theme.bgInput,
            border: `1px solid ${theme.border}`,
            borderRadius: theme.radius,
            color: theme.text,
            outline: 'none',
            boxSizing: 'border-box',
          }}
        />
      </div>

      {/* Node list */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '0 8px 8px' }}>
        {CATEGORIES.map(cat => {
          const nodes = filtered.filter(d => d.category === cat.key)
          if (nodes.length === 0) return null
          const isCollapsed = collapsed[cat.key]

          return (
            <div key={cat.key} style={{ marginBottom: '4px' }}>
              <div
                onClick={() => toggleCategory(cat.key)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '4px 0',
                  cursor: 'pointer',
                  fontSize: '10px',
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: '0.5px',
                  color: theme.textDim,
                  userSelect: 'none',
                }}
              >
                <div style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '2px',
                  background: NN_CATEGORY_COLORS[cat.key],
                }} />
                {cat.label}
                <span style={{
                  marginLeft: 'auto',
                  fontSize: '8px',
                  transform: isCollapsed ? 'rotate(-90deg)' : 'none',
                  transition: 'transform 0.15s',
                }}>
                  ▼
                </span>
              </div>
              {!isCollapsed && nodes.map(node => (
                <div
                  key={node.type}
                  draggable
                  onDragStart={e => handleDragStart(e, node.type)}
                  onClick={() => onAddNode(node.type, { x: 200, y: 200 })}
                  style={{
                    padding: '4px 8px',
                    fontSize: '11px',
                    color: theme.text,
                    borderRadius: theme.radius,
                    cursor: 'grab',
                    borderLeft: `2px solid ${NN_CATEGORY_COLORS[cat.key]}`,
                    marginBottom: '2px',
                    marginLeft: '4px',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background = theme.bgHover }}
                  onMouseLeave={e => { e.currentTarget.style.background = 'transparent' }}
                >
                  {node.name}
                </div>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
