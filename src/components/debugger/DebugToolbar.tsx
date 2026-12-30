import React from 'react';
import { useDebugStore } from '../../store/debugStore';
import { useMacroStore } from '../../store/macroStore';
import { theme } from '../../styles/theme';
import { buildMacroPayload } from '../../services/macroRunner';

const DEBUG_TINT = '#F6EBC9';
const DEBUG_BORDER = '#E0C878';
const DEBUG_GOLD = '#8A6A12';

export const DebugToolbar: React.FC = () => {
  const { active, currentActionId, currentActionType, errorMessage, step, continueExecution, stopExecution } = useDebugStore();
  const selectedMacro = useMacroStore((s) => s.selectedMacro());

  const handleDebugStart = async () => {
    if (!selectedMacro) return;
    const debugStore = useDebugStore.getState();
    debugStore.startDebug(selectedMacro.id);
    try {
      await window.keyflow.engine.call('debug_macro', { macro: buildMacroPayload(selectedMacro) });
    } catch (e: any) {
      console.error('[Debug] Error:', e);
      debugStore.stopDebug();
    }
  };

  if (!active) {
    return (
      <button
        onClick={handleDebugStart}
        disabled={!selectedMacro}
        style={{
          background: DEBUG_TINT,
          color: DEBUG_GOLD,
          border: `1px solid ${DEBUG_BORDER}`,
          borderRadius: 4,
          padding: '4px 10px',
          cursor: selectedMacro ? 'pointer' : 'not-allowed',
          fontSize: 12,
          display: 'flex',
          alignItems: 'center',
          gap: 4,
        }}
      >
        Debug
      </button>
    );
  }

  return (
    <div style={{
      display: 'flex',
      alignItems: 'center',
      gap: 6,
      background: DEBUG_TINT,
      border: `1px solid ${DEBUG_BORDER}`,
      borderRadius: 4,
      padding: '2px 8px',
    }}>
      <span style={{ color: DEBUG_GOLD, fontSize: 11, marginRight: 4, fontWeight: 600 }}>
        DEBUG
      </span>

      {errorMessage ? (
        <span style={{ color: theme.error, fontSize: 11 }}>Error: {errorMessage}</span>
      ) : currentActionType ? (
        <span style={{ color: theme.textDim, fontSize: 11 }}>
          Paused at: {currentActionType}
        </span>
      ) : (
        <span style={{ color: theme.textDim, fontSize: 11 }}>Starting...</span>
      )}

      <button onClick={step} title="Step Over" style={btnStyle}>
        Step
      </button>
      <button onClick={continueExecution} title="Continue to end" style={btnStyle}>
        Continue
      </button>
      <button onClick={stopExecution} title="Stop debugging" style={{ ...btnStyle, color: theme.error }}>
        Stop
      </button>
    </div>
  );
};

const btnStyle: React.CSSProperties = {
  background: theme.bgPanel,
  color: theme.text,
  border: `1px solid ${theme.borderLight}`,
  borderRadius: 3,
  padding: '2px 8px',
  cursor: 'pointer',
  fontSize: 11,
};
