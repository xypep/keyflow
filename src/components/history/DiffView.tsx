import React from 'react';
import { DiffEntry } from '../../services/snapshotService';
import { theme } from '../../styles/theme';

interface Props {
  entries: DiffEntry[];
}

const COLORS: Record<DiffEntry['type'], string> = {
  added: '#2ea04326',
  removed: '#f8514926',
  modified: '#d2992226',
  unchanged: 'transparent',
};

const LABELS: Record<DiffEntry['type'], string> = {
  added: '+',
  removed: '-',
  modified: '~',
  unchanged: ' ',
};

export const DiffView: React.FC<Props> = ({ entries }) => {
  const changes = entries.filter(e => e.type !== 'unchanged');

  if (changes.length === 0) {
    return (
      <div style={{ color: theme.textMuted, fontSize: 11, padding: 8, fontStyle: 'italic' }}>
        No differences found.
      </div>
    );
  }

  return (
    <div style={{ marginTop: 8, border: `1px solid ${theme.borderLight}`, borderRadius: 4, overflow: 'hidden' }}>
      <div style={{ background: theme.bgToolbar, padding: '4px 8px', color: theme.textBright, fontSize: 11, fontWeight: 600 }}>
        Changes ({changes.length})
      </div>
      {changes.map((entry, i) => (
        <div key={i} style={{
          display: 'flex',
          alignItems: 'flex-start',
          gap: 6,
          padding: '3px 8px',
          background: COLORS[entry.type],
          borderBottom: `1px solid ${theme.border}`,
          fontSize: 11,
        }}>
          <span style={{ color: theme.textDim, fontFamily: 'monospace', width: 12, flexShrink: 0 }}>
            {LABELS[entry.type]}
          </span>
          <div style={{ flex: 1 }}>
            <span style={{ color: theme.text }}>{entry.actionType}</span>
            {entry.type === 'modified' && (
              <div style={{ fontSize: 10, color: theme.textDim, marginTop: 2 }}>
                <div style={{ color: theme.error }}>- {entry.oldSummary}</div>
                <div style={{ color: theme.success }}>+ {entry.newSummary}</div>
              </div>
            )}
            {entry.type === 'added' && entry.newSummary && (
              <span style={{ color: theme.textDim, marginLeft: 8, fontSize: 10 }}>{entry.newSummary}</span>
            )}
            {entry.type === 'removed' && entry.oldSummary && (
              <span style={{ color: theme.textDim, marginLeft: 8, fontSize: 10 }}>{entry.oldSummary}</span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};
