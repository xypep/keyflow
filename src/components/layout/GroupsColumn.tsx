import { useState, useRef, useEffect } from 'react'
import { useMacroStore } from '../../store/macroStore'
import { theme } from '../../styles/theme'
import { ContextMenu, type MenuItem } from '../common/ContextMenu'

const GROUP_COLORS = [
  '#888888', // gray (default)
  '#e06c75', // red
  '#e5986d', // orange
  '#e5c07b', // yellow
  '#98c379', // green
  '#56b6c2', // teal
  '#61afef', // blue
  '#c678dd', // purple
]

interface GroupsColumnProps {
  currentView: 'editor' | 'dashboard' | 'settings'
  onViewChange: (view: 'editor' | 'dashboard' | 'settings') => void
}

export function GroupsColumn({ currentView, onViewChange }: GroupsColumnProps) {
  const {
    groups,
    macros,
    selectedGroupId,
    selectGroup,
    addGroup,
    renameGroup,
    deleteGroup,
    setGroupColor,
    toggleGroupEnabled,
    macrosInGroup,
    moveMacroToGroup,
  } = useMacroStore()

  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null)
  const [showColorPicker, setShowColorPicker] = useState<{ groupId: string; x: number; y: number } | null>(null)
  const [isAddingGroup, setIsAddingGroup] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [dragOverGroupId, setDragOverGroupId] = useState<string | null>(null)
  const [flashGroupId, setFlashGroupId] = useState<string | null>(null)
  const [renamingGroupId, setRenamingGroupId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const newGroupInputRef = useRef<HTMLInputElement>(null)

  const handleAddGroup = () => {
    setIsAddingGroup(true)
    setNewGroupName('')
  }

  // Scroll new group input into view when it appears
  useEffect(() => {
    if (isAddingGroup && newGroupInputRef.current) {
      newGroupInputRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
      newGroupInputRef.current.focus()
    }
  }, [isAddingGroup])

  const confirmAddGroup = () => {
    if (newGroupName.trim()) {
      addGroup(newGroupName.trim())
    }
    setIsAddingGroup(false)
    setNewGroupName('')
  }

  const confirmRename = () => {
    if (renamingGroupId && renameValue.trim()) {
      renameGroup(renamingGroupId, renameValue.trim())
    }
    setRenamingGroupId(null)
    setRenameValue('')
  }

  const allMacroCount = macros.length

  return (
    <div style={{
      width: '100%',
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      background: theme.bgSidebar,
      borderRight: `1px solid ${theme.border}`,
      userSelect: 'none',
    }}>
      {/* Logo */}
      <div style={{
        padding: '10px 12px',
        borderBottom: `1px solid ${theme.border}`,
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        flexShrink: 0,
      }}>
        <div style={{
          width: '22px',
          height: '22px',
          background: theme.accent,
          borderRadius: '5px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '13px',
          fontWeight: 'bold',
          color: 'white',
          flexShrink: 0,
        }}>
          K
        </div>
        <span style={{ color: theme.textBright, fontSize: '13px', fontWeight: 700, letterSpacing: '-0.2px' }}>
          KeyFlow
        </span>
      </div>

      {/* Group list */}
      <div style={{ flex: 1, overflow: 'auto', padding: '6px 0' }}>
        {/* All Macros */}
        <GroupRow
          label="All Macros"
          count={allMacroCount}
          selected={selectedGroupId === null}
          enabled
          color="#555"
          onClick={() => selectGroup(null)}
          onContextMenu={null}
        />

        <div style={{
          height: '1px',
          background: theme.border,
          margin: '4px 10px',
        }} />

        {groups.map((group) => {
          const count = macrosInGroup(group.id).length
          const enabled = group.enabled !== false
          const color = group.color || GROUP_COLORS[0]

          return (
            <GroupRow
              key={group.id}
              label={group.name}
              count={count}
              selected={selectedGroupId === group.id}
              enabled={enabled}
              color={color}
              isRenaming={renamingGroupId === group.id}
              renameValue={renameValue}
              onRenameChange={setRenameValue}
              onRenameConfirm={confirmRename}
              onRenameCancel={() => { setRenamingGroupId(null); setRenameValue('') }}
              isDragOver={dragOverGroupId === group.id}
              isFlashing={flashGroupId === group.id}
              onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDragOverGroupId(group.id) }}
              onDragLeave={() => setDragOverGroupId(null)}
              onDrop={(e) => {
                e.preventDefault()
                setDragOverGroupId(null)
                const macroId = e.dataTransfer.getData('text/x-keyflow-macro')
                if (macroId) {
                  moveMacroToGroup(macroId, group.id)
                  setFlashGroupId(group.id)
                  setTimeout(() => setFlashGroupId(null), 600)
                }
              }}
              onClick={() => { selectGroup(group.id); if (currentView !== 'editor') onViewChange('editor') }}
              onContextMenu={(e) => {
                e.preventDefault()
                setContextMenu({
                  x: e.clientX,
                  y: e.clientY,
                  items: [
                    {
                      label: enabled ? 'Disable Group' : 'Enable Group',
                      icon: enabled ? '○' : '●',
                      onClick: () => toggleGroupEnabled(group.id),
                    },
                    {
                      label: 'Rename',
                      icon: '✎',
                      onClick: () => {
                        setRenamingGroupId(group.id)
                        setRenameValue(group.name)
                      },
                    },
                    {
                      label: 'Color',
                      icon: '◉',
                      onClick: () => {
                        setShowColorPicker({
                          groupId: group.id,
                          x: e.clientX,
                          y: e.clientY,
                        })
                      },
                    },
                    {
                      label: 'Delete Group',
                      icon: '✕',
                      danger: true,
                      onClick: () => {
                        if (confirm(`Delete "${group.name}" and all its macros?`)) deleteGroup(group.id)
                      },
                    },
                  ],
                })
              }}
            />
          )
        })}

        {/* Inline new group input */}
        {isAddingGroup && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '5px 10px',
          }}>
            <div style={{
              width: '10px',
              height: '10px',
              borderRadius: '3px',
              background: theme.accent,
              flexShrink: 0,
            }} />
            <input
              ref={newGroupInputRef}
              autoFocus
              placeholder="Group name..."
              value={newGroupName}
              onChange={(e) => setNewGroupName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') confirmAddGroup()
                if (e.key === 'Escape') { setIsAddingGroup(false); setNewGroupName('') }
              }}
              onBlur={() => confirmAddGroup()}
              style={{
                flex: 1,
                fontSize: '13px',
                color: theme.textBright,
                background: theme.bgInput,
                border: `1px solid ${theme.accent}`,
                borderRadius: '3px',
                padding: '1px 4px',
                outline: 'none',
              }}
            />
          </div>
        )}
      </div>

      {/* Bottom nav */}
      <div style={{
        padding: '6px',
        borderTop: `1px solid ${theme.border}`,
        display: 'flex',
        flexDirection: 'column',
        gap: '1px',
        flexShrink: 0,
      }}>
        <NavButton
          icon="+"
          label="New Group"
          onClick={handleAddGroup}
        />
        <NavButton
          icon="◩"
          label="Dashboard"
          active={currentView === 'dashboard'}
          onClick={() => onViewChange(currentView === 'dashboard' ? 'editor' : 'dashboard')}
        />
        <NavButton
          icon="⚙"
          label="Settings"
          active={currentView === 'settings'}
          onClick={() => onViewChange(currentView === 'settings' ? 'editor' : 'settings')}
        />
      </div>

      {/* Context Menu */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}

      {/* Color Picker popover */}
      {showColorPicker && (
        <>
          <div
            style={{ position: 'fixed', inset: 0, zIndex: 999 }}
            onClick={() => setShowColorPicker(null)}
          />
          <div style={{
            position: 'fixed',
            left: showColorPicker.x,
            top: showColorPicker.y,
            zIndex: 1000,
            background: theme.bgPanel,
            border: `1px solid ${theme.borderLight}`,
            borderRadius: theme.radiusLg,
            padding: '8px',
            display: 'flex',
            flexWrap: 'wrap',
            gap: '6px',
            width: '112px',
          }}>
            {GROUP_COLORS.map((c) => (
              <button
                key={c}
                onClick={() => {
                  setGroupColor(showColorPicker.groupId, c)
                  setShowColorPicker(null)
                }}
                style={{
                  width: '20px',
                  height: '20px',
                  borderRadius: '50%',
                  background: c,
                  border: `2px solid transparent`,
                  cursor: 'pointer',
                  padding: 0,
                }}
                onMouseEnter={(e) => (e.currentTarget.style.border = `2px solid white`)}
                onMouseLeave={(e) => (e.currentTarget.style.border = `2px solid transparent`)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

function GroupRow({
  label,
  count,
  selected,
  enabled,
  color,
  onClick,
  onContextMenu,
  isRenaming,
  renameValue,
  onRenameChange,
  onRenameConfirm,
  onRenameCancel,
  isDragOver,
  isFlashing,
  onDragOver,
  onDragLeave,
  onDrop,
}: {
  label: string
  count: number
  selected: boolean
  enabled: boolean
  color: string
  onClick: () => void
  onContextMenu: ((e: React.MouseEvent) => void) | null
  isRenaming?: boolean
  renameValue?: string
  onRenameChange?: (val: string) => void
  onRenameConfirm?: () => void
  onRenameCancel?: () => void
  isDragOver?: boolean
  isFlashing?: boolean
  onDragOver?: (e: React.DragEvent) => void
  onDragLeave?: () => void
  onDrop?: (e: React.DragEvent) => void
}) {
  const highlight = isDragOver || isFlashing
  return (
    <div
      onClick={isRenaming ? undefined : onClick}
      onContextMenu={onContextMenu || undefined}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '5px 10px',
        cursor: 'pointer',
        background: isDragOver
          ? `${theme.accent}33`
          : isFlashing
          ? `${theme.accent}22`
          : selected
          ? theme.bgSelected
          : 'transparent',
        borderLeft: highlight ? `2px solid ${theme.accent}` : '2px solid transparent',
        opacity: enabled ? 1 : 0.45,
        transition: 'all 0.15s ease',
        transform: isDragOver ? 'scale(1.02)' : 'scale(1)',
        boxShadow: isDragOver ? `inset 0 0 8px ${theme.accent}33` : 'none',
        ...(isFlashing ? { animation: 'groupDropFlash 0.6s ease' } : {}),
      }}
      onMouseEnter={(e) => { if (!selected && !highlight) e.currentTarget.style.background = theme.bgHover }}
      onMouseLeave={(e) => { if (!selected && !highlight) e.currentTarget.style.background = 'transparent' }}
    >
      <div style={{
        width: '10px',
        height: '10px',
        borderRadius: '3px',
        background: color,
        flexShrink: 0,
      }} />
      {isRenaming ? (
        <input
          autoFocus
          value={renameValue || ''}
          onChange={(e) => onRenameChange?.(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onRenameConfirm?.()
            if (e.key === 'Escape') onRenameCancel?.()
          }}
          onBlur={() => onRenameConfirm?.()}
          style={{
            flex: 1,
            fontSize: '13px',
            color: theme.textBright,
            background: theme.bgInput,
            border: `1px solid ${theme.accent}`,
            borderRadius: '3px',
            padding: '1px 4px',
            outline: 'none',
          }}
        />
      ) : (
        <span style={{
          flex: 1,
          fontSize: '13px',
          color: selected ? theme.textOnSelect : theme.text,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          fontWeight: selected ? 500 : 400,
        }}>
          {label}
        </span>
      )}
      <span style={{
        fontSize: '11px',
        color: selected ? theme.textOnSelect : theme.textDim,
        background: selected ? 'rgba(255,255,255,0.22)' : theme.bgActive,
        borderRadius: '8px',
        padding: '0 5px',
        flexShrink: 0,
        minWidth: '18px',
        textAlign: 'center',
      }}>
        {count}
      </span>
    </div>
  )
}

function NavButton({ icon, label, onClick, active }: { icon: string; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '7px',
        padding: '5px 8px',
        background: active ? theme.bgActive : 'transparent',
        color: active ? theme.textBright : theme.textDim,
        border: 'none',
        borderRadius: theme.radius,
        width: '100%',
        textAlign: 'left',
        fontSize: '12px',
        cursor: 'pointer',
      }}
      onMouseEnter={(e) => { if (!active) e.currentTarget.style.background = theme.bgHover }}
      onMouseLeave={(e) => { if (!active) e.currentTarget.style.background = active ? theme.bgActive : 'transparent' }}
    >
      <span style={{ fontSize: '13px', width: '16px', textAlign: 'center' }}>{icon}</span>
      {label}
    </button>
  )
}
