import { useEffect, useCallback } from 'react'
import { theme } from '../../styles/theme'
import { useTestStore } from '../../store/testStore'
import { useMacroStore, type MacroAction } from '../../store/macroStore'
import { buildMacroPayload, cancelMacro } from '../../services/macroRunner'
import { ModeToggle } from './ModeToggle'
import { ActionFeed } from './ActionFeed'
import { ComparisonView } from './ComparisonView'

interface TestWindowProps {
  onClose: () => void
}

/** Flatten a macro's action tree into a list of {type, description} for expected comparison */
function flattenActions(actions: MacroAction[]): { type: string; description: string }[] {
  const result: { type: string; description: string }[] = []
  for (const a of actions) {
    result.push({ type: a.type, description: describeAction(a) })
    if (a.children) result.push(...flattenActions(a.children))
    if (a.thenActions) result.push(...flattenActions(a.thenActions))
    if (a.elseActions) result.push(...flattenActions(a.elseActions))
  }
  return result
}

function describeAction(a: MacroAction): string {
  const p = a.params
  switch (a.type) {
    case 'type_text': return `Type "${p.text || ''}"`
    case 'type_keystroke': {
      const mods = (p.modifiers as string[]) || []
      return mods.length ? `Press ${mods.join('+')}+${p.key}` : `Press ${p.key}`
    }
    case 'move_click_mouse': return `${p.clickType || 'single'} ${p.button || 'left'} click at (${p.x}, ${p.y})`
    case 'copy': return 'Copy (Ctrl+C)'
    case 'cut': return 'Cut (Ctrl+X)'
    case 'paste': return 'Paste (Ctrl+V)'
    case 'set_clipboard_text': return `Set clipboard to "${(p.text as string || '').slice(0, 40)}"`
    case 'pause': return `Pause ${p.duration}ms`
    case 'comment': return `Comment: ${p.text}`
    case 'set_variable': return `Set ${p.variable} = "${p.value}"`
    default: return a.type
  }
}

export function TestWindow({ onClose }: TestWindowProps) {
  const {
    active, mode, currentRun, previousRun, expectedActions,
    setMode, startTest, addAction, updateAction, finishTest,
  } = useTestStore()

  const selectedMacro = useMacroStore(s => s.selectedMacro())

  // Listen for test events from the engine
  useEffect(() => {
    if (!window.keyflow) return

    const unsub = window.keyflow.engine.onEvent((event: string, data: unknown) => {
      const d = data as Record<string, unknown>

      if (event === 'test_action') {
        addAction({
          index: d.index as number,
          actionId: d.action_id as string,
          actionType: d.action_type as string,
          description: d.description as string,
          timestampMs: d.timestamp_ms as number,
          status: 'pending',
        })
      } else if (event === 'test_action_result') {
        updateAction(d.index as number, {
          status: d.status as 'success' | 'error' | 'cancelled',
          durationMs: d.duration_ms as number,
          error: d.error as string | undefined,
        })
      } else if (event === 'engine_exited') {
        finishTest(false, 0, 'The engine has stopped')
      } else if (event === 'test_finished') {
        finishTest(
          d.success as boolean,
          d.total_ms as number,
          d.error as string | undefined,
        )
      }
    })

    return unsub
  }, [])

  const handleRunTest = useCallback(async () => {
    if (!selectedMacro || !window.keyflow) return

    const expected = flattenActions(selectedMacro.actions)
    startTest(selectedMacro.id, selectedMacro.name, mode, expected)

    try {
      await window.keyflow.engine.call('test_macro', {
        macro: buildMacroPayload(selectedMacro),
        mode,
      })
    } catch (err: any) {
      finishTest(false, 0, err?.message || String(err))
    }
  }, [selectedMacro, mode, startTest, finishTest])

  const isRunning = currentRun && !currentRun.finished

  return (
    <div style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(0,0,0,0.5)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1000,
    }} onClick={onClose}>
      <div style={{
        background: theme.bg,
        border: `1px solid ${theme.borderLight}`,
        borderRadius: theme.radiusLg,
        width: '700px',
        height: '550px',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
      }} onClick={e => e.stopPropagation()}>
        {/* Title bar */}
        <div style={{
          padding: '10px 16px',
          borderBottom: `1px solid ${theme.border}`,
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          background: theme.bgPanel,
        }}>
          <span style={{ fontSize: '13px', fontWeight: 600, color: theme.textBright }}>
            Test Window
          </span>
          {selectedMacro && (
            <span style={{ fontSize: '12px', color: theme.textDim }}>
              — {selectedMacro.name}
            </span>
          )}
          <div style={{ flex: 1 }} />

          <ModeToggle mode={mode} onChange={setMode} disabled={!!isRunning} />

          <button
            onClick={isRunning ? () => cancelMacro(currentRun.macroId) : handleRunTest}
            disabled={!isRunning && !selectedMacro}
            style={{
              padding: '4px 14px',
              borderRadius: theme.radius,
              fontSize: '12px',
              fontWeight: 500,
              background: isRunning ? theme.error : mode === 'sandbox' ? theme.warning : theme.success,
              color: '#FFFFFF',
              border: 'none',
              cursor: !isRunning && !selectedMacro ? 'not-allowed' : 'pointer',
              opacity: !isRunning && !selectedMacro ? 0.5 : 1,
            }}
          >
            {isRunning ? 'Stop' : mode === 'sandbox' ? 'Run Sandbox' : 'Run Live'}
          </button>

          <button onClick={onClose} style={{
            background: 'transparent',
            border: 'none',
            color: theme.textDim,
            fontSize: '16px',
            cursor: 'pointer',
            padding: '0 4px',
          }}>x</button>
        </div>

        {/* Status bar */}
        {currentRun && (
          <div style={{
            padding: '4px 16px',
            borderBottom: `1px solid ${theme.border}`,
            display: 'flex',
            gap: '16px',
            fontSize: '11px',
            color: theme.textDim,
            background: theme.bgToolbar,
          }}>
            <span>
              Mode: <strong style={{ color: currentRun.mode === 'sandbox' ? theme.warning : theme.success }}>
                {currentRun.mode}
              </strong>
            </span>
            <span>Actions: {currentRun.actions.length}</span>
            {currentRun.totalMs !== undefined && (
              <span>Total: {currentRun.totalMs}ms</span>
            )}
            {currentRun.finished && (
              <span style={{ color: currentRun.success ? theme.success : theme.error }}>
                {currentRun.success ? 'Completed' : `Failed: ${currentRun.error || 'unknown'}`}
              </span>
            )}
          </div>
        )}

        {/* Main content: Action Feed + Comparison */}
        <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
          {/* Left: Action Feed */}
          <div style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            borderRight: `1px solid ${theme.border}`,
          }}>
            <div style={{
              padding: '6px 12px',
              borderBottom: `1px solid ${theme.border}`,
              fontSize: '11px',
              fontWeight: 600,
              color: theme.textDim,
            }}>
              Action Feed
            </div>
            <ActionFeed
              actions={currentRun?.actions || []}
              mode={mode}
            />
          </div>

          {/* Right: Comparison */}
          <div style={{
            width: '50%',
            display: 'flex',
            flexDirection: 'column',
          }}>
            {currentRun ? (
              <ComparisonView
                currentRun={currentRun}
                previousRun={previousRun}
                expectedActions={expectedActions}
              />
            ) : (
              <div style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: theme.textMuted,
                fontSize: '12px',
              }}>
                Run a test to see comparison
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
