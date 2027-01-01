import React, { useState, useEffect } from 'react';
import { useMacroStore } from '../../store/macroStore';
import { getSnapshots, Snapshot, deleteSnapshot, diffSnapshots, DiffEntry } from '../../services/snapshotService';
import { DiffView } from './DiffView';
import { theme } from '../../styles/theme';

export const SnapshotPanel: React.FC = () => {
  const selectedMacro = useMacroStore((s) => s.selectedMacro());
  const updateMacro = useMacroStore((s) => s.updateMacro);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [selectedSnap, setSelectedSnap] = useState<string | null>(null);
  const [diff, setDiff] = useState<DiffEntry[] | null>(null);

  useEffect(() => {
    if (selectedMacro) {
      let current = true;
      setSnapshots([]);
      setSelectedSnap(null);
      setDiff(null);
      getSnapshots(selectedMacro.id)
        .then((all) => { if (current) setSnapshots(all); })
        .catch((err) => console.error('[Snapshots] Loading failed:', err));
      return () => { current = false; };
    }
  }, [selectedMacro?.id]);

  if (!selectedMacro) return null;

  const handleRestore = (snap: Snapshot) => {
    if (confirm(`Restore macro to snapshot from ${snap.label}?`)) {
      updateMacro(snap.data.id, {
        name: snap.data.name,
        actions: snap.data.actions,
        variables: snap.data.variables,
        triggers: snap.data.triggers,
      });
    }
  };

  const handleDelete = (snap: Snapshot) => {
    deleteSnapshot(selectedMacro.id, snap.id)
      .then(setSnapshots)
      .catch((err) => console.error('[Snapshots] Deleting failed:', err));
    if (selectedSnap === snap.id) {
      setSelectedSnap(null);
      setDiff(null);
    }
  };

  const handleViewDiff = (snap: Snapshot) => {
    if (selectedSnap === snap.id) {
      setSelectedSnap(null);
      setDiff(null);
    } else {
      setSelectedSnap(snap.id);
      setDiff(diffSnapshots(snap.data, selectedMacro));
    }
  };

  return (
    <div style={{ padding: 8 }}>
      <div style={{ color: theme.textBright, fontSize: 12, fontWeight: 600, marginBottom: 8 }}>
        Version History ({snapshots.length})
      </div>

      {snapshots.length === 0 ? (
        <div style={{ color: theme.textMuted, fontSize: 11, fontStyle: 'italic' }}>
          No snapshots yet. Snapshots are saved automatically when you edit macros.
        </div>
      ) : (
        <div style={{ maxHeight: 300, overflowY: 'auto' }}>
          {snapshots.map(snap => (
            <div key={snap.id} style={{
              padding: '6px 8px',
              borderBottom: `1px solid ${theme.border}`,
              background: selectedSnap === snap.id ? theme.accentLight : 'transparent',
              cursor: 'pointer',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: theme.text, fontSize: 11 }}>{snap.label}</span>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button onClick={() => handleViewDiff(snap)} style={smallBtn}>
                    {selectedSnap === snap.id ? 'Hide' : 'Diff'}
                  </button>
                  <button onClick={() => handleRestore(snap)} style={smallBtn}>
                    Restore
                  </button>
                  <button onClick={() => handleDelete(snap)} style={{ ...smallBtn, color: theme.error }}>
                    Del
                  </button>
                </div>
              </div>
              <div style={{ color: theme.textMuted, fontSize: 10 }}>
                {snap.data.actions.length} actions
              </div>
            </div>
          ))}
        </div>
      )}

      {diff && <DiffView entries={diff} />}
    </div>
  );
};

const smallBtn: React.CSSProperties = {
  background: theme.bgPanel,
  border: `1px solid ${theme.borderLight}`,
  color: theme.textDim,
  borderRadius: 3,
  padding: '1px 6px',
  cursor: 'pointer',
  fontSize: 10,
};
