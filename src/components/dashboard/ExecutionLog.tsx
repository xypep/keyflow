import React, { useState } from 'react';
import { useAnalyticsStore } from '../../store/analyticsStore';
import { theme } from '../../styles/theme';

interface Props {
  onNavigateToMacro?: (macroId: string) => void;
}

export const ExecutionLog: React.FC<Props> = ({ onNavigateToMacro }) => {
  const { logs } = useAnalyticsStore();
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <div style={{
      background: theme.bgPanel,
      border: `1px solid ${theme.border}`,
      borderRadius: 6,
      overflow: 'hidden',
    }}>
      <div style={{ padding: '8px 12px', borderBottom: `1px solid ${theme.border}` }}>
        <span style={{ color: theme.textBright, fontSize: 13, fontWeight: 600 }}>Execution Log</span>
        <span style={{ color: theme.textDim, fontSize: 11, marginLeft: 8 }}>({logs.length} entries)</span>
      </div>

      {logs.length === 0 ? (
        <div style={{ padding: 16, color: theme.textMuted, fontSize: 12, fontStyle: 'italic' }}>
          No execution logs yet. Run some macros to see data here.
        </div>
      ) : (
        <div style={{ maxHeight: 300, overflowY: 'auto' }}>
          {logs.map(log => (
            <div key={log.id}>
              <div
                onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '6px 12px',
                  borderBottom: `1px solid ${theme.border}`,
                  cursor: 'pointer',
                  fontSize: 11,
                }}
              >
                <span style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: log.status === 'success' ? theme.success : log.status === 'error' ? theme.error : theme.warning,
                  flexShrink: 0,
                }} />
                <span
                  onClick={(e) => { e.stopPropagation(); onNavigateToMacro?.(log.macroId); }}
                  style={{ color: theme.textAccent, flex: 1, cursor: onNavigateToMacro ? 'pointer' : 'default' }}
                  title="Click to edit this macro"
                >{log.macroName}</span>
                <span style={{ color: theme.textDim }}>{log.durationMs}ms</span>
                <span style={{ color: theme.textMuted }}>
                  {new Date(log.timestamp).toLocaleTimeString()}
                </span>
              </div>

              {expandedId === log.id && log.actionTimings && (
                <div style={{ background: theme.bg, padding: '4px 12px 4px 28px' }}>
                  {log.actionTimings.map((at, i) => (
                    <div key={i} style={{
                      display: 'flex',
                      gap: 8,
                      padding: '2px 0',
                      fontSize: 10,
                      color: at.status === 'error' ? theme.error : theme.textDim,
                    }}>
                      <span style={{ width: 40, textAlign: 'right' }}>{at.durationMs}ms</span>
                      <span>{at.actionType}</span>
                      {at.error && <span style={{ color: theme.error }}>({at.error})</span>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
