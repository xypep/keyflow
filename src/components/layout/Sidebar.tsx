import { useState, useRef } from 'react'
import { useMacroStore } from '../../store/macroStore'
import { theme } from '../../styles/theme'
import { importKMMacros, type KMImportResult } from '../../services/importKM'
import { importPAFlow, type PAImportResult } from '../../services/importPA'
import { importKFV1Profile, type KFV1ImportResult } from '../../services/importKFV1'
import { parseKeyflowFile, importKeyflowResult, type KeyflowImportResult } from '../../services/importService'
import { ImportPreview } from '../common/ImportPreview'
import { KeyflowImportPreview } from '../common/KeyflowImportPreview'
import { ImportDialog } from '../common/ImportDialog'
import { ContextMenu, type MenuItem } from '../common/ContextMenu'
import { TemplatesBrowser } from '../templates/TemplatesBrowser'
import { RecordingControls } from '../recorder/RecordingControls'
import { v4 as uuid } from 'uuid'

interface SidebarProps {
  currentView?: 'editor' | 'dashboard' | 'settings'
  onViewChange?: (view: 'editor' | 'dashboard' | 'settings') => void
}

export function Sidebar({ currentView = 'editor', onViewChange }: SidebarProps) {
  const {
    groups,
    macros,
    selectedMacroId,
    selectMacro,
    addGroup,
    toggleGroup,
    renameGroup,
    deleteGroup,
    addMacro,
    deleteMacro,
    duplicateMacro,
    moveMacroToGroup,
    updateMacro,
    macrosInGroup,
  } = useMacroStore()

  const [newGroupName, setNewGroupName] = useState('')
  const [showNewGroup, setShowNewGroup] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  // Context menu state
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null)

  // Import state
  const [importSource, setImportSource] = useState<'km' | 'pa' | 'v1' | null>(null)
  const [kmResult, setKmResult] = useState<KMImportResult | null>(null)
  const [paResult, setPaResult] = useState<PAImportResult | null>(null)
  const [v1Result, setV1Result] = useState<KFV1ImportResult | null>(null)
  const [keyflowResult, setKeyflowResult] = useState<KeyflowImportResult | null>(null)
  const [showTemplates, setShowTemplates] = useState(false)
  const [showImportDialog, setShowImportDialog] = useState(false)

  // Drag macro between groups
  const [draggingMacroId, setDraggingMacroId] = useState<string | null>(null)
  const [dragOverGroupId, setDragOverGroupId] = useState<string | null>(null)

  const handleAddGroup = () => {
    if (newGroupName.trim()) {
      addGroup(newGroupName.trim())
      setNewGroupName('')
      setShowNewGroup(false)
    }
  }

  // Unified import handler from ImportDialog
  const handleUnifiedImport = async (file: File, source: 'kf' | 'km' | 'pa' | 'v1') => {
    setShowImportDialog(false)

    if (source === 'kf') {
      const result = await parseKeyflowFile(file)
      setKeyflowResult(result)
    } else if (source === 'km') {
      const text = await file.text()
      const result = importKMMacros(text)
      setImportSource('km')
      setKmResult(result)
    } else if (source === 'v1') {
      const text = await file.text()
      const result = importKFV1Profile(text, file.name.replace(/\.txt$/i, ''))
      setImportSource('v1')
      setV1Result(result)
    } else {
      const text = await file.text()
      const result = importPAFlow(text, file.name.replace(/\.(pad|txt|robin)$/i, ''))
      setImportSource('pa')
      setPaResult(result)
    }
  }

  const handleImportConfirm = () => {
    const store = useMacroStore.getState()

    const sourceName = importSource === 'km' ? 'KM Import'
      : importSource === 'v1' ? (v1Result?.name || 'V1 Import')
      : importSource === 'pa' ? (paResult?.name || 'PA Import')
      : 'Import'
    store.addGroup(sourceName)
    const updatedGroups = useMacroStore.getState().groups
    const newGroup = updatedGroups[updatedGroups.length - 1]
    const groupId = newGroup?.id || groups[0]?.id || 'default'

    if (importSource === 'km' && kmResult) {
      for (const imported of kmResult.macros) {
        store.addMacro(groupId)
        const allMacros = useMacroStore.getState().macros
        const newMacro = allMacros[allMacros.length - 1]
        if (newMacro) {
          store.updateMacro(newMacro.id, {
            name: imported.name,
            actions: imported.actions,
          })
        }
      }
    } else if (importSource === 'v1' && v1Result) {
      store.addMacro(groupId)
      const allMacros = useMacroStore.getState().macros
      const newMacro = allMacros[allMacros.length - 1]
      if (newMacro) {
        store.updateMacro(newMacro.id, {
          name: v1Result.name,
          actions: v1Result.actions,
        })
      }
    } else if (importSource === 'pa' && paResult) {
      store.addMacro(groupId)
      const allMacros = useMacroStore.getState().macros
      const newMacro = allMacros[allMacros.length - 1]
      if (newMacro) {
        store.updateMacro(newMacro.id, {
          name: paResult.name,
          actions: paResult.actions,
        })
      }
    }

    setImportSource(null)
    setKmResult(null)
    setPaResult(null)
    setV1Result(null)
  }

  const handleImportCancel = () => {
    setImportSource(null)
    setKmResult(null)
    setPaResult(null)
    setV1Result(null)
  }

  const handleKeyflowConfirm = () => {
    if (keyflowResult) {
      importKeyflowResult(keyflowResult)
      if (currentView !== 'editor') onViewChange?.('editor')
    }
    setKeyflowResult(null)
  }

  return (
    <div style={{
      width: '100%',
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      background: theme.bgSidebar,
      borderRight: `1px solid ${theme.border}`,
    }}>
      {/* Logo */}
      <div style={{
        padding: '12px 14px',
        borderBottom: `1px solid ${theme.border}`,
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
      }}>
        <div style={{
          width: '24px',
          height: '24px',
          background: theme.accent,
          borderRadius: '4px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '14px',
          fontWeight: 'bold',
          color: 'white',
        }}>
          K
        </div>
        <span style={{ color: theme.textBright, fontSize: '14px', fontWeight: 600 }}>
          KeyFlow
        </span>
      </div>

      {/* Action Buttons */}
      <div style={{
        padding: '8px 6px',
        display: 'flex',
        flexDirection: 'column',
        gap: '2px',
        borderBottom: `1px solid ${theme.border}`,
      }}>
        <SidebarButton
          icon="+"
          label="Add Macro"
          onClick={() => {
            const groupId = groups[0]?.id || 'default'
            addMacro(groupId)
          }}
        />
        <RecordingControls onViewChange={onViewChange} />
        <SidebarButton
          icon="⊞"
          label="Add Group"
          onClick={() => setShowNewGroup(!showNewGroup)}
        />
        <SidebarButton
          icon="↓"
          label="Import"
          onClick={() => setShowImportDialog(true)}
        />
        <SidebarButton
          icon="▤"
          label="Templates"
          onClick={() => setShowTemplates(true)}
        />
        <SidebarButton
          icon="◩"
          label="Dashboard"
          active={currentView === 'dashboard'}
          onClick={() => onViewChange?.(currentView === 'dashboard' ? 'editor' : 'dashboard')}
        />
        <SidebarButton
          icon="⚙"
          label="Settings"
          active={currentView === 'settings'}
          onClick={() => onViewChange?.(currentView === 'settings' ? 'editor' : 'settings')}
        />
      </div>

      {/* Search */}
      <div style={{ padding: '6px 8px', borderBottom: `1px solid ${theme.border}` }}>
        <input
          placeholder="Search macros..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{
            width: '100%',
            fontSize: '12px',
            padding: '5px 8px',
            background: theme.bgInput,
            border: `1px solid ${theme.border}`,
            borderRadius: theme.radius,
            color: theme.text,
          }}
        />
      </div>

      {/* New Group Input */}
      {showNewGroup && (
        <div style={{ padding: '6px 8px', borderBottom: `1px solid ${theme.border}` }}>
          <input
            autoFocus
            placeholder="Group name..."
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAddGroup()
              if (e.key === 'Escape') setShowNewGroup(false)
            }}
            style={{ width: '100%', fontSize: '12px' }}
          />
        </div>
      )}

      {/* Macro Groups & List */}
      <div style={{ flex: 1, overflow: 'auto', padding: '4px 0' }}>
        {groups.map((group) => {
          const allGroupMacros = macrosInGroup(group.id)
          const groupMacros = searchQuery
            ? allGroupMacros.filter((m) => m.name.toLowerCase().includes(searchQuery.toLowerCase()))
            : allGroupMacros
          if (searchQuery && groupMacros.length === 0) return null
          return (
            <div key={group.id}>
              {/* Group Header — drop target for macros */}
              <div
                onClick={() => toggleGroup(group.id)}
                onContextMenu={(e) => {
                  e.preventDefault()
                  setContextMenu({
                    x: e.clientX,
                    y: e.clientY,
                    items: [
                      { label: 'Rename Group', icon: '✎', onClick: () => {
                        const name = prompt('Rename group:', group.name)
                        if (name?.trim()) renameGroup(group.id, name.trim())
                      }},
                      { label: 'Add Macro Here', icon: '+', onClick: () => addMacro(group.id) },
                      { label: 'Collapse All', icon: '▶', onClick: () => {
                        groups.forEach(g => { if (g.expanded) toggleGroup(g.id) })
                      }},
                      { label: 'Delete Group', icon: '✕', danger: true, onClick: () => {
                        if (confirm(`Delete group "${group.name}" and all its macros?`)) deleteGroup(group.id)
                      }},
                    ],
                  })
                }}
                onDragOver={(e) => {
                  if (draggingMacroId) {
                    e.preventDefault()
                    setDragOverGroupId(group.id)
                  }
                }}
                onDragLeave={() => setDragOverGroupId(null)}
                onDrop={(e) => {
                  e.preventDefault()
                  if (draggingMacroId) {
                    moveMacroToGroup(draggingMacroId, group.id)
                    setDraggingMacroId(null)
                    setDragOverGroupId(null)
                  }
                }}
                style={{
                  padding: '5px 10px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  fontSize: '11px',
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  letterSpacing: '0.5px',
                  color: theme.textDim,
                  background: dragOverGroupId === group.id ? `${theme.accent}22` : 'transparent',
                  borderLeft: dragOverGroupId === group.id ? `2px solid ${theme.accent}` : '2px solid transparent',
                  transition: 'background 0.1s, border-color 0.1s',
                }}
              >
                <span style={{
                  fontSize: '8px',
                  transition: 'transform 0.15s',
                  transform: group.expanded ? 'rotate(90deg)' : 'rotate(0deg)',
                }}>
                  ▶
                </span>
                {group.name}
                <span style={{ marginLeft: 'auto', fontSize: '10px', color: theme.textMuted }}>
                  {groupMacros.length}
                </span>
              </div>

              {/* Macros in Group — draggable */}
              {group.expanded && groupMacros.map((macro) => (
                <div
                  key={macro.id}
                  draggable
                  onDragStart={(e) => {
                    setDraggingMacroId(macro.id)
                    e.dataTransfer.effectAllowed = 'move'
                    // Set a minimal drag image
                    const ghost = document.createElement('div')
                    ghost.textContent = macro.name
                    ghost.style.cssText = `position:absolute;top:-100px;padding:4px 10px;background:${theme.bgPanel};color:${theme.textBright};font-size:12px;border-radius:4px;border:1px solid ${theme.accent};`
                    document.body.appendChild(ghost)
                    e.dataTransfer.setDragImage(ghost, 0, 0)
                    setTimeout(() => document.body.removeChild(ghost), 0)
                  }}
                  onDragEnd={() => {
                    setDraggingMacroId(null)
                    setDragOverGroupId(null)
                  }}
                  onClick={() => { selectMacro(macro.id); if (currentView !== 'editor') onViewChange?.('editor'); }}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    const otherGroups = groups.filter(g => g.id !== macro.groupId)
                    setContextMenu({
                      x: e.clientX,
                      y: e.clientY,
                      items: [
                        { label: 'Rename', icon: '✎', onClick: () => {
                          const name = prompt('Rename macro:', macro.name)
                          if (name?.trim()) updateMacro(macro.id, { name: name.trim() })
                        }},
                        { label: 'Duplicate', icon: '⧉', onClick: () => duplicateMacro(macro.id) },
                        { label: macro.enabled ? 'Disable' : 'Enable', icon: macro.enabled ? '○' : '●', onClick: () => {
                          updateMacro(macro.id, { enabled: !macro.enabled })
                        }},
                        ...(otherGroups.map(g => ({
                          label: `Move to "${g.name}"`,
                          icon: '→',
                          onClick: () => moveMacroToGroup(macro.id, g.id),
                        }))),
                        { label: 'Delete', icon: '✕', danger: true, onClick: () => {
                          if (confirm(`Delete macro "${macro.name}"?`)) deleteMacro(macro.id)
                        }},
                      ],
                    })
                  }}
                  style={{
                    padding: '4px 10px 4px 24px',
                    cursor: draggingMacroId === macro.id ? 'grabbing' : 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    background: selectedMacroId === macro.id ? theme.bgSelected : 'transparent',
                    color: selectedMacroId === macro.id ? theme.textBright : theme.text,
                    fontSize: '13px',
                    opacity: draggingMacroId === macro.id ? 0.4 : 1,
                  }}
                  onMouseEnter={(e) => {
                    if (selectedMacroId !== macro.id && draggingMacroId !== macro.id) {
                      e.currentTarget.style.background = theme.bgHover
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (selectedMacroId !== macro.id) {
                      e.currentTarget.style.background = 'transparent'
                    }
                  }}
                >
                  <span style={{
                    width: '6px',
                    height: '6px',
                    borderRadius: '50%',
                    background: macro.enabled ? theme.success : theme.textMuted,
                    flexShrink: 0,
                  }} />
                  <span style={{
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}>
                    {macro.name}
                  </span>
                </div>
              ))}
            </div>
          )
        })}
      </div>

      {/* Bottom status */}
      <div style={{
        padding: '8px 12px',
        borderTop: `1px solid ${theme.border}`,
        fontSize: '11px',
        color: theme.textMuted,
      }}>
        {macros.length} macro{macros.length !== 1 ? 's' : ''}
      </div>

      {/* Import Dialog */}
      {showImportDialog && (
        <ImportDialog
          onClose={() => setShowImportDialog(false)}
          onFileSelected={handleUnifiedImport}
        />
      )}

      {/* Import Preview Modal */}
      {importSource && (kmResult || paResult || v1Result) && (
        <ImportPreview
          source={importSource}
          kmResult={kmResult || undefined}
          paResult={paResult || undefined}
          v1Result={v1Result || undefined}
          onConfirm={handleImportConfirm}
          onCancel={handleImportCancel}
        />
      )}

      {/* .keyflow Import Preview */}
      {keyflowResult && (
        <KeyflowImportPreview
          result={keyflowResult}
          onConfirm={handleKeyflowConfirm}
          onCancel={() => setKeyflowResult(null)}
        />
      )}

      {/* Templates Browser */}
      {showTemplates && (
        <TemplatesBrowser onClose={() => { setShowTemplates(false); if (currentView !== 'editor') onViewChange?.('editor') }} />
      )}

      {/* Context Menu */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}
    </div>
  )
}

function SidebarButton({ icon, label, onClick, active }: { icon: string; label: string; onClick: (e: React.MouseEvent) => void; active?: boolean }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '5px 8px',
        background: active ? theme.bgActive : 'transparent',
        color: active ? theme.textBright : theme.text,
        borderRadius: theme.radius,
        width: '100%',
        textAlign: 'left',
        fontSize: '13px',
      }}
      onMouseEnter={(e) => { e.currentTarget.style.background = theme.bgHover }}
      onMouseLeave={(e) => { e.currentTarget.style.background = active ? theme.bgActive : 'transparent' }}
    >
      <span style={{
        width: '20px',
        height: '20px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: theme.bgInput,
        borderRadius: '3px',
        fontSize: '12px',
      }}>
        {icon}
      </span>
      {label}
    </button>
  )
}
