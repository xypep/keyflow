import { useState, useEffect, useCallback } from 'react'
import { theme } from '../../styles/theme'
import { startRecording, stopRecording } from '../../services/recordingService'
import { RecordingOverlay } from './RecordingOverlay'
import { useMacroStore } from '../../store/macroStore'
import { v4 as uuid } from 'uuid'

interface RecordingControlsProps {
  onViewChange?: (view: 'editor' | 'dashboard') => void
}

export function RecordingControls({ onViewChange }: RecordingControlsProps) {
  const [isRecording, setIsRecording] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleStart = useCallback(async () => {
    if (isRecording) return
    setError(null)
    try {
      await startRecording()
      setIsRecording(true)
    } catch (err: any) {
      setError(err?.message || 'Failed to start recording')
    }
  }, [isRecording])

  const handleStop = useCallback(async () => {
    if (!isRecording) return
    try {
      const actions = await stopRecording()
      setIsRecording(false)

      if (actions.length === 0) {
        setError('No actions recorded')
        return
      }

      // Create a new macro with the recorded actions
      const store = useMacroStore.getState()
      const groupId = store.groups[0]?.id || 'default'
      store.addMacro(groupId)

      const allMacros = useMacroStore.getState().macros
      const newMacro = allMacros[allMacros.length - 1]
      if (newMacro) {
        store.updateMacro(newMacro.id, {
          name: `Recorded Macro (${new Date().toLocaleTimeString()})`,
          actions,
        })
        store.selectMacro(newMacro.id)
        onViewChange?.('editor')
      }
    } catch (err: any) {
      setIsRecording(false)
      setError(err?.message || 'Failed to stop recording')
    }
  }, [isRecording, onViewChange])

  // F9 hotkey to toggle recording
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'F9') {
        e.preventDefault()
        if (isRecording) {
          handleStop()
        } else {
          handleStart()
        }
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [isRecording, handleStart, handleStop])

  return (
    <>
      <button
        onClick={isRecording ? handleStop : handleStart}
        title={isRecording ? 'Stop Recording (F9)' : 'Start Recording (F9)'}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '5px 8px',
          background: isRecording ? '#3a1a1a' : 'transparent',
          color: isRecording ? theme.error : theme.text,
          borderRadius: theme.radius,
          width: '100%',
          textAlign: 'left',
          fontSize: '13px',
          border: isRecording ? `1px solid ${theme.error}` : 'none',
        }}
        onMouseEnter={(e) => {
          if (!isRecording) e.currentTarget.style.background = theme.bgHover
        }}
        onMouseLeave={(e) => {
          if (!isRecording) e.currentTarget.style.background = 'transparent'
        }}
      >
        <span style={{
          width: '20px',
          height: '20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: isRecording ? theme.error : theme.bgInput,
          borderRadius: '3px',
          fontSize: '12px',
          color: isRecording ? 'white' : undefined,
        }}>
          {isRecording ? '■' : '●'}
        </span>
        {isRecording ? 'Stop Recording' : 'Record'}
      </button>

      {error && (
        <div style={{
          padding: '4px 8px',
          fontSize: '10px',
          color: theme.error,
        }}>
          {error}
        </div>
      )}

      {isRecording && <RecordingOverlay onStop={handleStop} />}
    </>
  )
}
