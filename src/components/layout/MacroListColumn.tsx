import { useState, useCallback, useEffect, useRef } from 'react'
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
import { startRecording, stopRecording } from '../../services/recordingService'
import { RecordingOverlay } from '../recorder/RecordingOverlay'
import type { MacroTrigger } from '../../store/macroStore'

interface MacroListColumnProps {
  onViewChange: (view: 'editor' | 'dashboard' | 'settings') => void
}

// ── Trigger summary (concise) ─────────────────────────────────

function getTriggerBadge(trigger: MacroTrigger): string {
  switch (trigger.type) {
    case 'hotkey': {
      const mods = (trigger.config.modifiers as string[]) || []
      const key = (trigger.config.key as string) || ''
      return [...mods.map((m: string) => m === 'ctrl' ? '⌃' : m === 'shift' ? '⇧' : m === 'alt' ? '⌥' : m === 'win' ? '⊞' : m), key.toUpperCase()]
        .filter(Boolean).join('')
    }
    case 'typed_string': return `"${(trigger.config.string as string) || ''}"`
    case 'timer': {
      const mode = (trigger.config.mode as string)
      if (mode === 'schedule') return `⏰ ${trigger.config.scheduleTime as string}`
      const ms = (trigger.config.intervalMs as number) || 0
      return `⏱ ${ms >= 60000 ? `${(ms/60000).toFixed(0)}m` : `${(ms/1000).toFixed(0)}s`}`
    }
    case 'app_focus': return `⎋ ${(trigger.config.appName as string) || '?'}`
    case 'file_watch': return '📁'
    case 'window_watch': return `□ "${(trigger.config.titleContains as string) || ''}"`
    case 'clipboard_changed': return '📋'
    case 'script': return '$ script'
    case 'execute_macro': return '↩ macro'
    case 'telegram_message': return '✈ telegram'
    default: return ''
  }
}

// ── Main component ────────────────────────────────────────────

export function MacroListColumn({ onViewChange }: MacroListColumnProps) {
  const {
    groups,
    macros,
    selectedMacroId,
    selectedGroupId,
    selectMacro,
    addMacro,
    deleteMacro,
    duplicateMacro,
    moveMacroToGroup,
    updateMacro,
    macrosInGroup,
  } = useMacroStore()

  const [search, setSearch] = useState('')
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null)
  const [importSource, setImportSource] = useState<'km' | 'pa' | 'v1' | null>(null)
  const [kmResult, setKmResult] = useState<KMImportResult | null>(null)
  const [paResult, setPaResult] = useState<PAImportResult | null>(null)
  const [v1Result, setV1Result] = useState<KFV1ImportResult | null>(null)
  const [keyflowResult, setKeyflowResult] = useState<KeyflowImportResult | null>(null)
  const [showImportDialog, setShowImportDialog] = useState(false)
  const [showTemplates, setShowTemplates] = useState(false)
  const [isRecording, setIsRecording] = useState(false)
  const [recordError, setRecordError] = useState<string | null>(null)
  const [draggingMacroId, setDraggingMacroId] = useState<string | null>(null)
  const [dragOverMacroId, setDragOverMacroId] = useState<string | null>(null)

  // Determine which macros to show
  const visibleMacros = selectedGroupId
    ? macrosInGroup(selectedGroupId)
    : macros

  const filtered = search.trim()
    ? visibleMacros.filter((m) => m.name.toLowerCase().includes(search.toLowerCase()))
    : visibleMacros

  const groupName = selectedGroupId
    ? (groups.find((g) => g.id === selectedGroupId)?.name ?? 'Group')
    : 'All Macros'

  // Add macro to the current group
  const handleAddMacro = () => {
    const groupId = selectedGroupId || groups[0]?.id || 'default'
    addMacro(groupId)
    onViewChange('editor')
  }

  // Recording
  const handleRecord = useCallback(async () => {
    if (isRecording) {
      try {
        const actions = await stopRecording()
        setIsRecording(false)
        if (actions.length === 0) { setRecordError('No actions recorded'); return }
        const store = useMacroStore.getState()
        const groupId = selectedGroupId || store.groups[0]?.id || 'default'
        store.addMacro(groupId)
        const allMacros = useMacroStore.getState().macros
        const newMacro = allMacros[allMacros.length - 1]
        if (newMacro) {
          store.updateMacro(newMacro.id, {
            name: `Recorded Macro (${new Date().toLocaleTimeString()})`,
            actions,
          })
          store.selectMacro(newMacro.id)
          onViewChange('editor')
        }
      } catch (err: any) {
        setIsRecording(false)
        setRecordError(err?.message || 'Failed to stop')
      }
    } else {
      setRecordError(null)
      try { await startRecording(); setIsRecording(true) }
      catch (err: any) { setRecordError(err?.message || 'Failed to start') }
    }
  }, [isRecording, selectedGroupId, onViewChange])

  // F9 toggle recording
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'F9') { e.preventDefault(); handleRecord() }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [handleRecord])

  // Import handlers
  const handleUnifiedImport = async (file: File, source: 'kf' | 'km' | 'pa' | 'v1') => {
    setShowImportDialog(false)
    if (source === 'kf') {
      const result = await parseKeyflowFile(file)
      setKeyflowResult(result)
    } else if (source === 'km') {
      const text = await file.text()
      setImportSource('km')
      setKmResult(importKMMacros(text))
    } else if (source === 'v1') {
      const text = await file.text()
      setImportSource('v1')
      setV1Result(importKFV1Profile(text, file.name.replace(/\.txt$/i, '')))
    } else {
      const text = await file.text()
      setImportSource('pa')
      setPaResult(importPAFlow(text, file.name.replace(/\.(pad|txt|robin)$/i, '')))
    }
  }

  const handleImportConfirm = () => {
    const store = useMacroStore.getState()
    const sourceName = importSource === 'km' ? 'KM Import'
      : importSource === 'v1' ? (v1Result?.name || 'V1 Import')
      : (paResult?.name || 'PA Import')
    store.addGroup(sourceName)
    const updatedGroups = useMacroStore.getState().groups
    const newGroup = updatedGroups[updatedGroups.length - 1]
    const groupId = newGroup?.id || groups[0]?.id || 'default'

    if (importSource === 'km' && kmResult) {
      for (const imported of kmResult.macros) {
        store.addMacro(groupId)
        const m = useMacroStore.getState().macros.slice(-1)[0]
        if (m) store.updateMacro(m.id, { name: imported.name, actions: imported.actions })
      }
    } else if (importSource === 'v1' && v1Result) {
      store.addMacro(groupId)
      const m = useMacroStore.getState().macros.slice(-1)[0]
      if (m) store.updateMacro(m.id, { name: v1Result.name, actions: v1Result.actions })
    } else if (importSource === 'pa' && paResult) {
      store.addMacro(groupId)
      const m = useMacroStore.getState().macros.slice(-1)[0]
      if (m) store.updateMacro(m.id, { name: paResult.name, actions: paResult.actions })
    }
    setImportSource(null); setKmResult(null); setPaResult(null); setV1Result(null)
  }

  const handleKeyflowConfirm = () => {
    if (keyflowResult) { importKeyflowResult(keyflowResult); onViewChange('editor') }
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
      {/* Header */}
      <div style={{
        padding: '8px 10px 6px',
        borderBottom: `1px solid ${theme.border}`,
        flexShrink: 0,
      }}>
        <div style={{
          fontSize: '11px',
          fontWeight: 600,
          textTransform: 'uppercase',
          letterSpacing: '0.6px',
          color: theme.textDim,
          marginBottom: '6px',
        }}>
          {groupName}
        </div>
        {/* Search */}
        <input
          placeholder="Search macros..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{
            width: '100%',
            fontSize: '12px',
            padding: '5px 8px',
            background: theme.bgInput,
            border: `1px solid ${theme.border}`,
            borderRadius: theme.radius,
            color: theme.text,
            outline: 'none',
            boxSizing: 'border-box',
          }}
          onFocus={(e) => e.currentTarget.style.borderColor = theme.accent}
          onBlur={(e) => e.currentTarget.style.borderColor = theme.border}
        />
      </div>

      {/* Toolbar */}
      <div style={{
        padding: '4px 6px',
        borderBottom: `1px solid ${theme.border}`,
        display: 'flex',
        gap: '2px',
        flexShrink: 0,
      }}>
        <ToolbarBtn title="New Macro" onClick={handleAddMacro}>+ New</ToolbarBtn>
        <ToolbarBtn
          title={isRecording ? 'Stop Recording (F9)' : 'Record Macro (F9)'}
          onClick={handleRecord}
          style={{ color: isRecording ? theme.error : undefined }}
        >
          {isRecording ? '■ Stop' : '● Record'}
        </ToolbarBtn>
        <ToolbarBtn title="Import" onClick={() => setShowImportDialog(true)}>Import</ToolbarBtn>
        <ToolbarBtn title="Templates" onClick={() => setShowTemplates(true)}>Templates</ToolbarBtn>
      </div>

      {recordError && (
        <div style={{ padding: '4px 10px', fontSize: '11px', color: theme.error, flexShrink: 0 }}>
          {recordError}
        </div>
      )}

      {/* Macro list */}
      <div style={{ flex: 1, overflow: 'auto', padding: '4px 0' }}>
        {filtered.length === 0 && (
          <div style={{
            padding: '24px 16px',
            textAlign: 'center',
            color: theme.textMuted,
            fontSize: '12px',
          }}>
            {search ? 'No macros match' : 'No macros yet'}
          </div>
        )}

        {filtered.map((macro) => {
          const firstTrigger = macro.triggers.find((t) => t.enabled)
          const badge = firstTrigger ? getTriggerBadge(firstTrigger) : null
          const isDragging = draggingMacroId === macro.id
          const isDragOver = dragOverMacroId === macro.id
          const isSelected = selectedMacroId === macro.id

          return (
            <div
              key={macro.id}
              draggable
              onDragStart={(e) => {
                setDraggingMacroId(macro.id)
                e.dataTransfer.effectAllowed = 'move'
                e.dataTransfer.setData('text/x-keyflow-macro', macro.id)
              }}
              onDragEnd={() => {
                setDraggingMacroId(null)
                setDragOverMacroId(null)
              }}
              onDragOver={(e) => {
                if (draggingMacroId && draggingMacroId !== macro.id) {
                  e.preventDefault()
                  setDragOverMacroId(macro.id)
                }
              }}
              onDragLeave={() => setDragOverMacroId(null)}
              onDrop={(e) => {
                e.preventDefault()
                if (draggingMacroId && macro.groupId) {
                  moveMacroToGroup(draggingMacroId, macro.groupId)
                }
                setDraggingMacroId(null)
                setDragOverMacroId(null)
              }}
              onClick={() => { selectMacro(macro.id); onViewChange('editor') }}
              onContextMenu={(e) => {
                e.preventDefault()
                const otherGroups = groups.filter((g) => g.id !== macro.groupId)
                setContextMenu({
                  x: e.clientX,
                  y: e.clientY,
                  items: [
                    {
                      label: macro.enabled ? 'Disable' : 'Enable',
                      icon: macro.enabled ? '○' : '●',
                      onClick: () => updateMacro(macro.id, { enabled: !macro.enabled }),
                    },
                    {
                      label: 'Rename',
                      icon: '✎',
                      onClick: () => {
                        const name = prompt('Rename macro:', macro.name)
                        if (name?.trim()) updateMacro(macro.id, { name: name.trim() })
                      },
                    },
                    {
                      label: 'Duplicate',
                      icon: '⧉',
                      onClick: () => duplicateMacro(macro.id),
                    },
                    ...otherGroups.map((g) => ({
                      label: `Move to "${g.name}"`,
                      icon: '→',
                      onClick: () => moveMacroToGroup(macro.id, g.id),
                    })),
                    {
                      label: 'Delete',
                      icon: '✕',
                      danger: true,
                      onClick: () => {
                        if (confirm(`Delete macro "${macro.name}"?`)) deleteMacro(macro.id)
                      },
                    },
                  ],
                })
              }}
              style={{
                padding: '7px 10px',
                cursor: isDragging ? 'grabbing' : 'pointer',
                display: 'flex',
                flexDirection: 'column',
                gap: '3px',
                background: selectedMacroId === macro.id
                  ? theme.bgSelected
                  : isDragOver
                  ? `${theme.accent}22`
                  : 'transparent',
                borderLeft: selectedMacroId === macro.id
                  ? `2px solid ${theme.accent}`
                  : isDragOver
                  ? `2px solid ${theme.accent}`
                  : '2px solid transparent',
                opacity: isDragging ? 0.4 : macro.enabled ? 1 : 0.5,
                transition: 'opacity 0.15s ease, background 0.1s ease',
              }}
              onMouseEnter={(e) => {
                if (selectedMacroId !== macro.id && !isDragging) {
                  e.currentTarget.style.background = theme.bgHover
                }
              }}
              onMouseLeave={(e) => {
                if (selectedMacroId !== macro.id) {
                  e.currentTarget.style.background = 'transparent'
                }
              }}
            >
              {/* Name row */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                <span style={{
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  background: macro.enabled ? theme.success : (isSelected ? 'rgba(255,255,255,0.6)' : theme.textMuted),
                  flexShrink: 0,
                }} />
                <span style={{
                  fontSize: '13px',
                  color: isSelected ? theme.textOnSelect : theme.text,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  fontWeight: isSelected ? 500 : 400,
                  flex: 1,
                }}>
                  {macro.name}
                </span>
              </div>

              {/* Trigger / scope badge row */}
              {(badge || macro.appScope) && (
                <div style={{
                  display: 'flex',
                  gap: '5px',
                  paddingLeft: '14px',
                  flexWrap: 'wrap',
                }}>
                  {badge && (
                    <span style={{
                      fontSize: '10px',
                      color: isSelected ? theme.textOnSelect : theme.textAccent,
                      background: isSelected ? 'rgba(255,255,255,0.22)' : `${theme.accent}18`,
                      border: `1px solid ${isSelected ? 'rgba(255,255,255,0.35)' : `${theme.accent}44`}`,
                      borderRadius: '3px',
                      padding: '0 5px',
                      fontFamily: 'Consolas, monospace',
                      whiteSpace: 'nowrap',
                    }}>
                      {badge}
                    </span>
                  )}
                  {macro.appScope && macro.appScope.mode !== 'all' && (
                    <span style={{
                      fontSize: '10px',
                      color: isSelected ? theme.textOnSelect : theme.textDim,
                      background: isSelected ? 'rgba(255,255,255,0.18)' : theme.bgActive,
                      borderRadius: '3px',
                      padding: '0 5px',
                      whiteSpace: 'nowrap',
                    }}>
                      {macro.appScope.mode === 'specific'
                        ? macro.appScope.apps.slice(0, 2).join(', ')
                        : `not ${macro.appScope.apps.slice(0, 1).join(', ')}`}
                    </span>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>

      {/* Bottom count */}
      <div style={{
        padding: '6px 12px',
        borderTop: `1px solid ${theme.border}`,
        fontSize: '11px',
        color: theme.textMuted,
        flexShrink: 0,
      }}>
        {filtered.length} macro{filtered.length !== 1 ? 's' : ''}
        {search && ` matching "${search}"`}
      </div>

      {/* Dialogs */}
      {showImportDialog && (
        <ImportDialog onClose={() => setShowImportDialog(false)} onFileSelected={handleUnifiedImport} />
      )}
      {importSource && (kmResult || paResult || v1Result) && (
        <ImportPreview
          source={importSource}
          kmResult={kmResult || undefined}
          paResult={paResult || undefined}
          v1Result={v1Result || undefined}
          onConfirm={handleImportConfirm}
          onCancel={() => { setImportSource(null); setKmResult(null); setPaResult(null); setV1Result(null) }}
        />
      )}
      {keyflowResult && (
        <KeyflowImportPreview
          result={keyflowResult}
          onConfirm={handleKeyflowConfirm}
          onCancel={() => setKeyflowResult(null)}
        />
      )}
      {showTemplates && (
        <TemplatesBrowser onClose={() => { setShowTemplates(false); onViewChange('editor') }} />
      )}
      {isRecording && <RecordingOverlay onStop={handleRecord} />}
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

function ToolbarBtn({
  children,
  onClick,
  title,
  style,
}: {
  children: React.ReactNode
  onClick: () => void
  title?: string
  style?: React.CSSProperties
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      style={{
        padding: '3px 8px',
        fontSize: '11px',
        background: 'transparent',
        color: theme.textDim,
        border: `1px solid transparent`,
        borderRadius: theme.radius,
        cursor: 'pointer',
        whiteSpace: 'nowrap',
        ...style,
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.background = theme.bgHover
        e.currentTarget.style.color = theme.textBright
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.background = 'transparent'
        e.currentTarget.style.color = style?.color ?? theme.textDim
      }}
    >
      {children}
    </button>
  )
}
