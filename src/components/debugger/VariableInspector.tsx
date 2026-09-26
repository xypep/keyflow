import React from 'react';
import { useDebugStore } from '../../store/debugStore';
import { theme } from '../../styles/theme';

export const VariableInspector: React.FC = () => {
  const { active, variables, currentActionId, currentActionType } = useDebugStore();

  if (!active) return null;

  const entries = Object.entries(variables);

  return (
    <div style={{
      background: theme.bgPanel,
      border: `1px solid ${theme.borderLight}`,
      borderRadius: 4,
      padding: 8,
      marginTop: 8,
    }}>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 6,
      }}>
        <span style={{ color: theme.warning, fontSize: 12, fontWeight: 600 }}>
          Variable Inspector
        </span>
        {currentActionType && (
          <span style={{ color: theme.textDim, fontSize: 10 }}>
            at: {currentActionType}
          </span>
        )}
      </div>

      {entries.length === 0 ? (
        <div style={{ color: theme.textMuted, fontSize: 11, fontStyle: 'italic' }}>
          No variables set
        </div>
      ) : (
        <div style={{ maxHeight: 200, overflowY: 'auto' }}>
          {entries.map(([key, value]) => (
            <div key={key} style={{
              display: 'flex',
              justifyContent: 'space-between',
              padding: '2px 4px',
              borderBottom: `1px solid ${theme.border}`,
              fontSize: 11,
            }}>
              <span style={{ color: theme.textAccent, fontFamily: 'Consolas, monospace' }}>{key}</span>
              <span style={{ color: theme.text, fontFamily: 'Consolas, monospace', maxWidth: 200, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {value}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
