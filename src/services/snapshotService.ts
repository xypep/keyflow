import { Macro } from '../store/macroStore';
import { readSnapshots, writeSnapshots } from './storage';

const MAX_SNAPSHOTS = 50;

export interface Snapshot {
  id: string;
  macroId: string;
  timestamp: number;
  label: string;
  data: Macro;
}

/** One change after the other, so that none overwrites another. */
let queue: Promise<unknown> = Promise.resolve();
function change(macroId: string, edit: (snapshots: Snapshot[]) => Snapshot[]): Promise<Snapshot[]> {
  const result = queue.then(async () => {
    const before = await getSnapshots(macroId);
    const after = edit(before);
    if (after !== before) writeSnapshots(macroId, after);
    return after;
  });
  queue = result.catch(() => {});
  return result;
}

/** Keep this state of the macro, unless the newest snapshot is the same. */
export async function saveSnapshot(macro: Macro, label?: string): Promise<void> {
  const snapshot: Snapshot = {
    id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    macroId: macro.id,
    timestamp: Date.now(),
    label: label || new Date().toLocaleString(),
    data: JSON.parse(JSON.stringify(macro)),
  };
  await change(macro.id, (snapshots) =>
    JSON.stringify(snapshots[0]?.data) === JSON.stringify(snapshot.data)
      ? snapshots
      : [snapshot, ...snapshots].slice(0, MAX_SNAPSHOTS));
}

export function getSnapshots(macroId: string): Promise<Snapshot[]> {
  return readSnapshots<Snapshot>(macroId);
}

/** Returns the remaining snapshots. */
export function deleteSnapshot(macroId: string, snapshotId: string): Promise<Snapshot[]> {
  return change(macroId, (snapshots) => snapshots.filter((s) => s.id !== snapshotId));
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
