import { useState, useEffect, useMemo } from 'react'
import { useMacroStore, type AppScope, type MacroAction } from '../../store/macroStore'
import { useDebugStore } from '../../store/debugStore'
import { TriggerConfig } from './TriggerConfig'
import { theme } from '../../styles/theme'
import { SequentialView } from '../workflow/SequentialView'
import { NodeGraphView } from '../workflow/NodeGraphView'
import { DebugToolbar } from '../debugger/DebugToolbar'
import { VariableInspector } from '../debugger/VariableInspector'
import { SnapshotPanel } from '../history/SnapshotPanel'
import { logExecution, ActionTiming } from '../../services/analyticsService'
import { saveSnapshot } from '../../services/snapshotService'
import { ExportDialog } from '../common/ExportDialog'
import { TestWindow } from '../testwindow/TestWindow'
import { useSettingsStore } from '../../store/settingsStore'

type ViewMode = 'list' | 'graph'

export function Editor() {
  const [viewMode, setViewMode] = useState<ViewMode>('list')
  const [showSnapshots, setShowSnapshots] = useState(false)
  const [showExport, setShowExport] = useState(false)
  const [showTest, setShowTest] = useState(false)
  const selectedMacro = useMacroStore((s) => s.selectedMacro())
  const updateMacro = useMacroStore((s) => s.updateMacro)
  const runningMacroId = useMacroStore((s) => s.runningMacroId)
  const setRunningMacro = useMacroStore((s) => s.setRunningMacro)
  const setActionStatus = useMacroStore((s) => s.setActionStatus)
  const clearActionStatuses = useMacroStore((s) => s.clearActionStatuses)
  const undo = useMacroStore((s) => s.undo)
  const redo = useMacroStore((s) => s.redo)
  const removeAction = useMacroStore((s) => s.removeAction)
  const expandedActionId = useMacroStore((s) => s.expandedActionId)
  const setExpandedAction = useMacroStore((s) => s.setExpandedAction)
  const navigateBack = useMacroStore((s) => s.navigateBack)
  const navigateForward = useMacroStore((s) => s.navigateForward)
  const debugActive = useDebugStore((s) => s.active)
  const telegramBotToken = useSettingsStore((s) => s.telegramBotToken)

  // Check if macro has "Activate Neural Network" action — forces graph view
  const hasNeuralNetwork = useMemo(() => {
    if (!selectedMacro) return false
    const findNN = (acts: MacroAction[]): boolean =>
      acts.some(a =>
        a.type === 'activate_neural_network'
        || (a.children && findNN(a.children))
        || (a.thenActions && findNN(a.thenActions))
        || (a.elseActions && findNN(a.elseActions))
      )
    return findNN(selectedMacro.actions)
  }, [selectedMacro?.actions])

  // Listen for debug events from the Rust engine
  useEffect(() => {
    if (!window.keyflow) return
    const unsub = window.keyflow.engine.onEvent((event: string, data: unknown) => {
      const d = data as Record<string, unknown>
      const ds = useDebugStore.getState()

      if (event === 'debug_paused') {
        ds.setPaused(
          d.action_id as string,
          d.action_type as string,
          (d.variables || {}) as Record<string, string>,
        )
        setActionStatus(d.action_id as string, 'running')
      } else if (event === 'debug_action_completed') {
        ds.setActionCompleted(
          d.action_id as string,
          (d.variables || {}) as Record<string, string>,
        )
        setActionStatus(d.action_id as string, 'done')
      } else if (event === 'debug_action_error') {
        ds.setActionError(
          d.action_id as string,
          d.error as string,
          (d.variables || {}) as Record<string, string>,
        )
        setActionStatus(d.action_id as string, 'error')
      } else if (event === 'debug_finished') {
        ds.setFinished((d.variables || {}) as Record<string, string>)
      }
    })
    return unsub
  }, [])

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const active = document.activeElement
      const isTyping = active?.tagName === 'INPUT' || active?.tagName === 'TEXTAREA' || active?.closest?.('[contenteditable]')

      if (e.ctrlKey && e.key === 'z' && !e.shiftKey && !isTyping) {
        e.preventDefault()
        undo()
      } else if (((e.ctrlKey && e.key === 'y') || (e.ctrlKey && e.shiftKey && e.key === 'Z')) && !isTyping) {
        e.preventDefault()
        redo()
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && expandedActionId && selectedMacro && !isTyping) {
        e.preventDefault()
        removeAction(selectedMacro.id, expandedActionId)
      } else if (e.key === 'Escape' && expandedActionId) {
        setExpandedAction(null)
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault()
        navigateBack()
      } else if (e.altKey && e.key === 'ArrowRight') {
        e.preventDefault()
        navigateForward()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [undo, redo, expandedActionId, selectedMacro, removeAction, setExpandedAction, navigateBack, navigateForward])

  // Mouse side button navigation (back/forward)
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (e.button === 3) { e.preventDefault(); navigateBack() }
      if (e.button === 4) { e.preventDefault(); navigateForward() }
    }
    window.addEventListener('mouseup', handler)
    window.addEventListener('auxclick', (e) => {
      if (e.button === 3 || e.button === 4) e.preventDefault()
    })
    return () => {
      window.removeEventListener('mouseup', handler)
    }
  }, [navigateBack, navigateForward])

  // Auto-save snapshot when macro changes
  useEffect(() => {
    if (!selectedMacro) return
    const timeout = setTimeout(() => {
      saveSnapshot(selectedMacro)
    }, 2000)
    return () => clearTimeout(timeout)
  }, [selectedMacro?.actions])

  if (!selectedMacro) {
    return (
      <div style={{
        flex: 1,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: theme.textMuted,
        fontSize: '14px',
      }}>
        Select a macro to edit
      </div>
    )
  }

  const isRunning = runningMacroId === selectedMacro.id

  const handleRun = async () => {
    if (isRunning || selectedMacro.actions.length === 0) return

    clearActionStatuses()
    setRunningMacro(selectedMacro.id)

    // Mark all actions as pending
    selectedMacro.actions.forEach((a) => setActionStatus(a.id, 'pending'))

    const startTime = Date.now()
    const actionTimings: ActionTiming[] = []

    try {
      // Subscribe to engine events for live status updates
      const unsubscribe = window.keyflow.engine.onEvent((event: string, data: unknown) => {
        const d = data as Record<string, unknown>
        if (event === 'action_started') {
          setActionStatus(d.action_id as string, 'running')
        } else if (event === 'action_completed') {
          setActionStatus(d.action_id as string, 'done')
          actionTimings.push({
            actionId: d.action_id as string,
            actionType: d.action_type as string,
            durationMs: (d.duration_ms as number) || 0,
            status: 'success',
          })
        } else if (event === 'action_error') {
          setActionStatus(d.action_id as string, 'error')
          actionTimings.push({
            actionId: d.action_id as string,
            actionType: d.action_type as string,
            durationMs: 0,
            status: 'error',
            error: d.error as string,
          })
        }
      })

      await window.keyflow.engine.call('execute_macro', {
        macro: {
          id: selectedMacro.id,
          name: selectedMacro.name,
          actions: selectedMacro.actions,
          variables: selectedMacro.variables,
          ...(telegramBotToken ? { telegram_bot_token: telegramBotToken } : {}),
        },
      })

      unsubscribe()

      logExecution({
        macroId: selectedMacro.id,
        macroName: selectedMacro.name,
        timestamp: startTime,
        durationMs: Date.now() - startTime,
        status: 'success',
        triggerType: 'manual',
        actionTimings,
      })
    } catch (err: any) {
      console.error('Macro execution failed:', err)
      logExecution({
        macroId: selectedMacro.id,
        macroName: selectedMacro.name,
        timestamp: startTime,
        durationMs: Date.now() - startTime,
        status: 'error',
        triggerType: 'manual',
        error: err?.message || String(err),
        actionTimings,
      })
    } finally {
      setRunningMacro(null)
    }
  }

  return (
    <div style={{
      flex: 1,
      display: 'flex',
      flexDirection: 'column',
      height: '100%',
      overflow: 'hidden',
    }}>
      {/* Top Section: Name + Trigger Config */}
      <div style={{
        padding: '16px 20px',
        borderBottom: `1px solid ${theme.border}`,
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        flexShrink: 0,
      }}>
        {/* Logo + Name row */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '12px',
        }}>
          <div style={{
            width: '36px',
            height: '36px',
            background: theme.bgInput,
            border: `1px solid ${theme.borderLight}`,
            borderRadius: theme.radius,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '18px',
            flexShrink: 0,
            cursor: 'pointer',
          }}>
            ⚡
          </div>

          <input
            value={selectedMacro.name}
            onChange={(e) => updateMacro(selectedMacro.id, { name: e.target.value })}
            style={{
              flex: 1,
              fontSize: '16px',
              fontWeight: 500,
              background: 'transparent',
              border: `1px solid transparent`,
              borderRadius: theme.radius,
              padding: '6px 10px',
              color: theme.textBright,
            }}
            onFocus={(e) => {
              e.currentTarget.style.border = `1px solid ${theme.borderFocus}`
              e.currentTarget.style.background = theme.bgInput
            }}
            onBlur={(e) => {
              e.currentTarget.style.border = '1px solid transparent'
              e.currentTarget.style.background = 'transparent'
            }}
          />

          <button
            onClick={() => updateMacro(selectedMacro.id, { enabled: !selectedMacro.enabled })}
            style={{
              padding: '5px 12px',
              borderRadius: theme.radius,
              fontSize: '11px',
              fontWeight: 500,
              background: selectedMacro.enabled ? theme.success : theme.bgInput,
              border: selectedMacro.enabled ? `1px solid ${theme.success}` : `1px solid ${theme.borderLight}`,
              color: selectedMacro.enabled ? '#FFFFFF' : theme.textDim,
            }}
          >
            {selectedMacro.enabled ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        <TriggerConfig />

        {/* App Scope */}
        <AppScopeConfig
          scope={selectedMacro.appScope}
          onChange={(appScope) => updateMacro(selectedMacro.id, { appScope })}
        />
      </div>

      {/* Toolbar */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '6px',
        padding: '6px 12px',
        borderBottom: `1px solid ${theme.border}`,
        background: theme.bgToolbar,
        flexShrink: 0,
      }}>
        <ToolbarButton
          label={isRunning ? '⏹ Stop' : '▶ Run'}
          accent
          onClick={handleRun}
          disabled={isRunning || debugActive || selectedMacro.actions.length === 0}
        />
        <DebugToolbar />
        <ToolbarButton
          label="Test"
          onClick={() => setShowTest(true)}
          disabled={isRunning || debugActive || selectedMacro.actions.length === 0}
        />
        <div style={{ flex: 1 }} />
        <ToolbarButton label="Export" onClick={() => setShowExport(true)} />
        <ToolbarButton label="History" active={showSnapshots} onClick={() => setShowSnapshots(!showSnapshots)} />
        <ToolbarButton
          label="List"
          active={viewMode === 'list' && !hasNeuralNetwork}
          onClick={() => setViewMode('list')}
          disabled={hasNeuralNetwork}
        />
        <ToolbarButton label="Graph" active={viewMode === 'graph' || hasNeuralNetwork} onClick={() => setViewMode('graph')} />
      </div>

      {/* Debug Variable Inspector */}
      {debugActive && (
        <div style={{ padding: '0 12px', flexShrink: 0 }}>
          <VariableInspector />
        </div>
      )}

      {/* Snapshot Panel */}
      {showSnapshots && (
        <div style={{ flexShrink: 0, borderBottom: `1px solid ${theme.border}`, maxHeight: 250, overflowY: 'auto' }}>
          <SnapshotPanel />
        </div>
      )}

      {/* Export Dialog */}
      {showExport && selectedMacro && (
        <ExportDialog macro={selectedMacro} onClose={() => setShowExport(false)} />
      )}

      {/* Test Window */}
      {showTest && (
        <TestWindow onClose={() => setShowTest(false)} />
      )}


      {/* Workflow Area */}
      {viewMode === 'list' && !hasNeuralNetwork ? (
        <div style={{
          flex: 1,
          overflow: 'auto',
          padding: '10px 16px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: '4px',
        }}>
          <div style={{
            fontSize: '11px',
            fontWeight: 600,
            color: theme.textDim,
            letterSpacing: '0.2px',
            padding: '0 2px 6px',
          }}>
            Will execute the following actions:
          </div>
          <SequentialView macroId={selectedMacro.id} actions={selectedMacro.actions} />
        </div>
      ) : (
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <NodeGraphView macroId={selectedMacro.id} actions={selectedMacro.actions} />
        </div>
      )}
    </div>
  )
}

// ── App Scope Config ──────────────────────────────────────────

function AppScopeConfig({
  scope,
  onChange,
}: {
  scope: AppScope | undefined
  onChange: (scope: AppScope) => void
}) {
  const [editing, setEditing] = useState(false)
  const mode = scope?.mode ?? 'all'
  const apps = scope?.apps ?? []

  const setMode = (m: AppScope['mode']) => onChange({ mode: m, apps })
  const setApps = (raw: string) =>
    onChange({ mode, apps: raw.split('\n').map((s) => s.trim()).filter(Boolean) })

  return (
    <div style={{
      background: theme.bgPanel,
      border: `1px solid ${theme.border}`,
      borderRadius: theme.radius,
      padding: '8px 12px',
      fontSize: '12px',
    }}>
      <div
        style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer' }}
        onClick={() => setEditing(!editing)}
      >
        <span style={{ color: theme.textBright, fontWeight: 500, flex: 1 }}>
          Available in these applications:
        </span>
        <span style={{
          fontSize: '11px',
          color: mode === 'all' ? theme.textDim : theme.textAccent,
          background: mode === 'all' ? 'transparent' : `${theme.accent}22`,
          borderRadius: theme.radius,
          padding: '1px 6px',
        }}>
          {mode === 'all' ? 'All Applications' : mode === 'specific' ? `${apps.length} app${apps.length !== 1 ? 's' : ''}` : `All except ${apps.length}`}
        </span>
        <span style={{ fontSize: '9px', color: theme.textMuted, transform: editing ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s' }}>▶</span>
      </div>

      {editing && (
        <div style={{ marginTop: '8px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div style={{ display: 'flex', gap: '6px' }}>
            {(['all', 'specific', 'except'] as const).map((m) => (
              <label key={m} style={{
                display: 'flex', alignItems: 'center', gap: '4px',
                fontSize: '11px', color: theme.textDim, cursor: 'pointer',
              }}>
                <input
                  type="radio"
                  name="appScopeMode"
                  checked={mode === m}
                  onChange={() => setMode(m)}
                  style={{ accentColor: theme.accent }}
                />
                {m === 'all' ? 'All Applications' : m === 'specific' ? 'Specific Applications' : 'All Except'}
              </label>
            ))}
          </div>

          {mode !== 'all' && (
            <div>
              <div style={{ fontSize: '11px', color: theme.textMuted, marginBottom: '4px' }}>
                One app name per line (e.g. notepad.exe or Notepad):
              </div>
              <textarea
                value={apps.join('\n')}
                onChange={(e) => setApps(e.target.value)}
                rows={3}
                placeholder="notepad.exe&#10;chrome.exe"
                style={{
                  width: '100%',
                  background: theme.bgInput,
                  border: `1px solid ${theme.borderLight}`,
                  borderRadius: theme.radius,
                  padding: '5px 8px',
                  color: theme.textBright,
                  fontSize: '12px',
                  resize: 'vertical',
                  fontFamily: 'Consolas, monospace',
                  boxSizing: 'border-box',
                }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// ── Execution Target Config ────────────────────────────────────


function ToolbarButton({ label, accent, active, onClick, disabled }: {
  label: string
  accent?: boolean
  active?: boolean
  onClick?: () => void
  disabled?: boolean
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        padding: '4px 10px',
        borderRadius: theme.radius,
        fontSize: '12px',
        background: accent ? theme.accent : active ? theme.bgActive : 'transparent',
        color: accent ? 'white' : active ? theme.textBright : theme.textDim,
        border: active ? `1px solid ${theme.borderLight}` : '1px solid transparent',
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : 1,
      }}
      onMouseEnter={(e) => {
        if (!accent && !active && !disabled) e.currentTarget.style.background = theme.bgHover
      }}
      onMouseLeave={(e) => {
        if (!accent && !active && !disabled) e.currentTarget.style.background = 'transparent'
      }}
    >
      {label}
    </button>
  )
}
