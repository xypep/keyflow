import { flattenActions } from '../models/actionInfo';
import type { Macro, MacroAction } from '../store/macroStore';
import { readSnapshots, writeSnapshots } from './storage';

const MAX_SNAPSHOTS = 50;

export interface Snapshot {
  id: string;
  macroId: string;
  timestamp: number;
  label: string;
  data: Macro;
}

const listeners = new Set<(macroId: string, snapshots: Snapshot[]) => void>();

/** Called whenever snapshots of a macro were saved or deleted. Returns an unsubscribe function. */
export function onSnapshotsChanged(listener: (macroId: string, snapshots: Snapshot[]) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** One change after the other, so that none overwrites another. */
let queue: Promise<unknown> = Promise.resolve();
function change(macroId: string, edit: (snapshots: Snapshot[]) => Snapshot[]): Promise<Snapshot[]> {
  const result = queue.then(async () => {
    const before = await getSnapshots(macroId);
    const after = edit(before);
    if (after !== before) {
      writeSnapshots(macroId, after);
      listeners.forEach((listener) => listener(macroId, after));
    }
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
    label: label ?? '',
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
  before?: MacroAction;
  after?: MacroAction;
}

/** All actions of the newer version in their order. Removed ones stand where they were. */
export function diffSnapshots(older: Macro, newer: Macro): DiffEntry[] {
  const before = flattenActions(older.actions);
  const old = new Map(before.map((a) => [a.id, a]));
  const entries = flattenActions(newer.actions).map((after): DiffEntry => {
    const was = old.get(after.id);
    if (!was) return { type: 'added', after };
    return { type: JSON.stringify(was.params) === JSON.stringify(after.params) ? 'unchanged' : 'modified', before: was, after };
  });
  const kept = new Set(entries.map((e) => e.before?.id));
  before.forEach((action, i) => {
    if (kept.has(action.id)) return;
    const previous = entries.findIndex((e) => e.before && e.before.id === before[i - 1]?.id);
    entries.splice(previous + 1, 0, { type: 'removed', before: action });
  });
  return entries;
}
