import { useState } from 'react'
import { useMacroStore } from '../../store/macroStore'
import { theme } from '../../styles/theme'

export function VariablesPanel() {
  const selectedMacro = useMacroStore((s) => s.selectedMacro())
  const addVariable = useMacroStore((s) => s.addVariable)
  const updateVariable = useMacroStore((s) => s.updateVariable)
  const deleteVariable = useMacroStore((s) => s.deleteVariable)
  const [newVarName, setNewVarName] = useState('')
  const [editingIdx, setEditingIdx] = useState<number | null>(null)

  if (!selectedMacro) {
    return (
      <div style={{
        width: '100%',
        height: '100%',
        background: theme.bgPanel,
        borderLeft: `1px solid ${theme.border}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: theme.textMuted,
        fontSize: '12px',
      }}>
        No macro selected
      </div>
    )
  }

  const handleAddVariable = () => {
    if (newVarName.trim()) {
      addVariable(selectedMacro.id, newVarName.trim())
      setNewVarName('')
    }
  }

  return (
    <div style={{
      width: '100%',
      height: '100%',
      background: theme.bgPanel,
      borderLeft: `1px solid ${theme.border}`,
      display: 'flex',
      flexDirection: 'column',
    }}>
      {/* Header */}
      <div style={{
        padding: '10px 12px',
        borderBottom: `1px solid ${theme.border}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}>
        <span style={{
          fontSize: '11px',
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.5px',
          color: theme.textDim,
        }}>
          Variables
        </span>
        <span style={{
          fontSize: '10px',
          color: theme.textMuted,
        }}>
          {selectedMacro.variables.length}
        </span>
      </div>

      {/* Variable List */}
      <div style={{ flex: 1, overflow: 'auto', padding: '4px 0' }}>
        {selectedMacro.variables.map((variable, idx) => (
          <div
            key={idx}
            onClick={() => setEditingIdx(editingIdx === idx ? null : idx)}
            style={{
              padding: '6px 12px',
              borderBottom: `1px solid ${theme.border}`,
              cursor: 'pointer',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.background = theme.bgHover }}
            onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent' }}
          >
            {/* Variable name */}
            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '4px',
            }}>
              <span style={{
                color: theme.actionVariable,
                fontSize: '12px',
                fontFamily: 'monospace',
              }}>
                {variable.name}
              </span>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  deleteVariable(selectedMacro.id, idx)
                }}
                style={{
                  background: 'transparent',
                  color: theme.textMuted,
                  fontSize: '14px',
                  padding: '0 4px',
                  lineHeight: 1,
                }}
                onMouseEnter={(e) => { e.currentTarget.style.color = theme.error }}
                onMouseLeave={(e) => { e.currentTarget.style.color = theme.textMuted }}
              >
                ×
              </button>
            </div>

            {/* Expanded edit view */}
            {editingIdx === idx && (
              <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <input
                  value={variable.name}
                  onChange={(e) => updateVariable(selectedMacro.id, idx, { name: e.target.value })}
                  onClick={(e) => e.stopPropagation()}
                  placeholder="Name"
                  style={{ fontSize: '12px', width: '100%' }}
                />
                <input
                  value={variable.value}
                  onChange={(e) => updateVariable(selectedMacro.id, idx, { value: e.target.value })}
                  onClick={(e) => e.stopPropagation()}
                  placeholder="Value"
                  style={{ fontSize: '12px', width: '100%' }}
                />
              </div>
            )}

            {/* Collapsed value preview */}
            {editingIdx !== idx && variable.value && (
              <div style={{
                fontSize: '11px',
                color: theme.textMuted,
                marginTop: '2px',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}>
                = {variable.value}
              </div>
            )}
          </div>
        ))}

        {selectedMacro.variables.length === 0 && (
          <div style={{
            padding: '20px 12px',
            textAlign: 'center',
            color: theme.textMuted,
            fontSize: '12px',
          }}>
            No variables defined
          </div>
        )}
      </div>

      {/* Add Variable */}
      <div style={{
        padding: '8px',
        borderTop: `1px solid ${theme.border}`,
        display: 'flex',
        gap: '4px',
      }}>
        <input
          value={newVarName}
          onChange={(e) => setNewVarName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') handleAddVariable() }}
          placeholder="New variable..."
          style={{
            flex: 1,
            fontSize: '12px',
            padding: '4px 8px',
          }}
        />
        <button
          onClick={handleAddVariable}
          disabled={!newVarName.trim()}
          style={{
            padding: '4px 10px',
            background: theme.accent,
            color: 'white',
            borderRadius: theme.radius,
            fontSize: '12px',
          }}
        >
          +
        </button>
      </div>
    </div>
  )
}
