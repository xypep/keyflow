import { useState, useCallback, useRef, useEffect } from 'react'
import { GroupsColumn } from './components/layout/GroupsColumn'
import { MacroListColumn } from './components/layout/MacroListColumn'
import { Editor } from './components/layout/Editor'
import { VariablesPanel } from './components/layout/VariablesPanel'
import { Dashboard } from './components/dashboard/Dashboard'
import { Settings } from './components/settings/Settings'
import { PromptDialog } from './components/common/PromptDialog'
import { theme } from './styles/theme'
import { startTriggerSync, setupTriggerListener } from './services/triggerSync'
import { useMacroStore, persistMacroState } from './store/macroStore'

function useResizer(initialWidth: number, min: number, max: number, side: 'left' | 'right') {
  const [width, setWidth] = useState(initialWidth)
  const dragging = useRef(false)
  const startX = useRef(0)
  const startWidth = useRef(0)

  const onMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    dragging.current = true
    startX.current = e.clientX
    startWidth.current = width
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'

    const onMouseMove = (ev: MouseEvent) => {
      if (!dragging.current) return
      const delta = side === 'left'
        ? ev.clientX - startX.current
        : startX.current - ev.clientX
      const newWidth = Math.min(max, Math.max(min, startWidth.current + delta))
      setWidth(newWidth)
    }

    const onMouseUp = () => {
      dragging.current = false
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      document.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('mouseup', onMouseUp)
    }

    document.addEventListener('mousemove', onMouseMove)
    document.addEventListener('mouseup', onMouseUp)
  }, [width, min, max, side])

  return { width, onMouseDown }
}

function App() {
  const macroList = useResizer(theme.macroListColumnWidth, 180, 380, 'left')
  const variables = useResizer(theme.variablesPanelWidth, 180, 450, 'right')
  const [view, setView] = useState<'editor' | 'dashboard' | 'settings'>('editor')

  // Engine status indicator
  const [engineConnected, setEngineConnected] = useState(false)
  const [emergencyKey, setEmergencyKey] = useState('')

  useEffect(() => {
    if (window.keyflow) {
      let unmounted = false
      let stopSync: (() => void) | undefined
      window.keyflow.engine.getStatus().then((s) => {
        if (unmounted) return
        setEngineConnected(s.running)
        if (!s.running) return
        stopSync = startTriggerSync()
        window.keyflow.engine.call('emergency_key')
          .then((r) => setEmergencyKey((r as { hotkey: string }).hotkey))
          .catch((err) => console.error('[App] No emergency key:', err))
      })

      // Listen for trigger_fired events and auto-execute macros
      const unsubscribe = setupTriggerListener()
      const unsubExit = window.keyflow.engine.onEvent((event) => {
        if (event === 'engine_exited') setEngineConnected(false)
      })

      // Listen for save-before-quit signal from main process
      const unsubSave = window.keyflow.app.onSaveBeforeQuit?.(() => {
        console.log('[App] Saving macros before quit...')
        persistMacroState()
        window.keyflow.app.readyToQuit?.()
      })

      return () => {
        unmounted = true
        stopSync?.()
        unsubscribe()
        unsubExit()
        unsubSave?.()
      }
    }
  }, [])

  return (
    <div style={{
      display: 'flex',
      height: '100vh',
      width: '100vw',
      overflow: 'hidden',
      background: theme.bg,
    }}>
      {/* Pane 1: Groups column (fixed width) */}
      <div style={{ width: theme.groupsColumnWidth, flexShrink: 0, height: '100%' }}>
        <GroupsColumn currentView={view} onViewChange={setView} />
      </div>

      {/* Pane 2: Macro list column (resizable) */}
      <div style={{ width: macroList.width, flexShrink: 0, height: '100%' }}>
        <MacroListColumn onViewChange={setView} />
      </div>

      {/* Resizer between macro list and editor */}
      <div
        className="resizer"
        onMouseDown={macroList.onMouseDown}
      />

      {/* Pane 3: Editor / Dashboard / Settings */}
      <div style={{
        flex: 1,
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        background: theme.bg,
        minWidth: 0,
      }}>
        {view === 'settings' ? <Settings /> : view === 'dashboard' ? <Dashboard onNavigateToMacro={(macroId) => {
          useMacroStore.getState().selectMacro(macroId)
          setView('editor')
        }} /> : <Editor />}

        {/* Status line */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '4px',
          fontSize: '10px',
          color: theme.textMuted,
          padding: '4px 12px',
          borderTop: `1px solid ${theme.border}`,
          flexShrink: 0,
        }}>
          <div style={{
            width: '6px',
            height: '6px',
            borderRadius: '50%',
            background: engineConnected ? theme.success : theme.error,
          }} />
          Engine {engineConnected ? 'connected' : 'offline'}
          {engineConnected && emergencyKey && (
            <span title="Stops all macros and releases all keys, in every program">
              · Emergency stop: {emergencyKey}
            </span>
          )}
        </div>
      </div>

      {/* Resizer between editor and variables */}
      <div
        className="resizer"
        onMouseDown={variables.onMouseDown}
      />

      {/* Pane 4: Variables panel (resizable) */}
      <div style={{ width: variables.width, flexShrink: 0, height: '100%' }}>
        <VariablesPanel />
      </div>

      {/* Prompt dialog */}
      <PromptDialog />
    </div>
  )
}

export default App
