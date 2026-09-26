import { Macro } from '../store/macroStore';

const MAX_SNAPSHOTS = 50;

export interface Snapshot {
  id: string;
  macroId: string;
  timestamp: number;
  label: string;
  data: Macro;
}

function getStorageKey(macroId: string): string {
  return `keyflow_snapshots_${macroId}`;
}

export function saveSnapshot(macro: Macro, label?: string): Snapshot {
  const snapshot: Snapshot = {
    id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    macroId: macro.id,
    timestamp: Date.now(),
    label: label || new Date().toLocaleString(),
    data: JSON.parse(JSON.stringify(macro)),
  };

  const snapshots = getSnapshots(macro.id);
  snapshots.unshift(snapshot);

  // Trim to max
  if (snapshots.length > MAX_SNAPSHOTS) {
    snapshots.length = MAX_SNAPSHOTS;
  }

  localStorage.setItem(getStorageKey(macro.id), JSON.stringify(snapshots));
  return snapshot;
}

export function getSnapshots(macroId: string): Snapshot[] {
  try {
    const raw = localStorage.getItem(getStorageKey(macroId));
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function getSnapshot(macroId: string, snapshotId: string): Snapshot | null {
  const snapshots = getSnapshots(macroId);
  return snapshots.find(s => s.id === snapshotId) || null;
}

export function deleteSnapshot(macroId: string, snapshotId: string): void {
  const snapshots = getSnapshots(macroId).filter(s => s.id !== snapshotId);
  localStorage.setItem(getStorageKey(macroId), JSON.stringify(snapshots));
}

export interface DiffEntry {
  type: 'added' | 'removed' | 'modified' | 'unchanged';
  actionType: string;
  actionId: string;
  oldSummary?: string;
  newSummary?: string;
}

export function diffSnapshots(older: Macro, newer: Macro): DiffEntry[] {
  const diffs: DiffEntry[] = [];
  const oldActions = flattenActions(older.actions);
  const newActions = flattenActions(newer.actions);

  const oldMap = new Map(oldActions.map(a => [a.id, a]));
  const newMap = new Map(newActions.map(a => [a.id, a]));

  // Check for removed and modified
  for (const [id, oldAction] of oldMap) {
    const newAction = newMap.get(id);
    if (!newAction) {
      diffs.push({ type: 'removed', actionType: oldAction.type, actionId: id, oldSummary: summarize(oldAction) });
    } else if (JSON.stringify(oldAction.params) !== JSON.stringify(newAction.params)) {
      diffs.push({
        type: 'modified',
        actionType: newAction.type,
        actionId: id,
        oldSummary: summarize(oldAction),
        newSummary: summarize(newAction),
      });
    } else {
      diffs.push({ type: 'unchanged', actionType: newAction.type, actionId: id });
    }
  }

  // Check for added
  for (const [id, newAction] of newMap) {
    if (!oldMap.has(id)) {
      diffs.push({ type: 'added', actionType: newAction.type, actionId: id, newSummary: summarize(newAction) });
    }
  }

  return diffs;
}

function flattenActions(actions: any[]): any[] {
  const result: any[] = [];
  for (const action of actions) {
    result.push(action);
    if (action.children) result.push(...flattenActions(action.children));
    if (action.thenActions) result.push(...flattenActions(action.thenActions));
    if (action.elseActions) result.push(...flattenActions(action.elseActions));
  }
  return result;
}

function summarize(action: any): string {
  const type = action.type || 'unknown';
  const params = action.params || {};
  const firstVal = Object.values(params)[0];
  if (typeof firstVal === 'string' && firstVal.length > 0) {
    return `${type}: ${firstVal.slice(0, 40)}`;
  }
  return type;
}
