import { getDocument, setDocument } from './storage';
import { dayKey } from '../utils/format';

const MAX_ENTRIES = 1000;

export interface ExecutionLog {
  id: string;
  macroId: string;
  macroName: string;
  timestamp: number;
  durationMs: number;
  status: 'success' | 'error' | 'cancelled';
  triggerType: string;
  error?: string;
  actionTimings?: ActionTiming[];
}

export interface ActionTiming {
  actionId: string;
  actionType: string;
  durationMs: number;
  status: 'success' | 'error';
  error?: string;
}

const listeners = new Set<() => void>();

/** Called after every run. Returns an unsubscribe function. */
export function onLogsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** All stored runs, the oldest first */
export function loadLogs(): ExecutionLog[] {
  const logs = getDocument<ExecutionLog[]>('history');
  return Array.isArray(logs) ? [...logs] : [];
}

function saveLogs(logs: ExecutionLog[]): void {
  setDocument('history', logs.slice(-MAX_ENTRIES));
  listeners.forEach((listener) => listener());
}

export function logExecution(entry: Omit<ExecutionLog, 'id'>): ExecutionLog {
  const log: ExecutionLog = {
    ...entry,
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  };
  const logs = loadLogs();
  logs.push(log);
  saveLogs(logs);
  return log;
}

/** Runs per day, today is the last one */
export function getExecutionsOverTime(logs: ExecutionLog[], days: number, now = Date.now()): { date: string; count: number; failed: number; durationMs: number }[] {
  const daily = new Map<string, { count: number; failed: number; durationMs: number }>();
  const day = new Date(now);
  day.setHours(12, 0, 0, 0);
  day.setDate(day.getDate() - days + 1);
  for (let d = 0; d < days; d++) {
    daily.set(dayKey(day.getTime()), { count: 0, failed: 0, durationMs: 0 });
    day.setDate(day.getDate() + 1);
  }
  for (const log of logs) {
    const entry = daily.get(dayKey(log.timestamp));
    if (!entry) continue;
    entry.count++;
    entry.durationMs += log.durationMs;
    if (log.status === 'error') entry.failed++;
  }
  return [...daily].map(([date, counts]) => ({ date, ...counts }));
}

/** Share of the runs that did not fail in percent, null without runs. Cancelled runs do not count. */
export function getSuccessRate(logs: ExecutionLog[]): number | null {
  const ended = logs.filter((l) => l.status !== 'cancelled');
  return ended.length ? (ended.filter((l) => l.status === 'success').length / ended.length) * 100 : null;
}

export function clearLogs(): void {
  saveLogs([]);
}

/** How long actions take by type, the slowest first */
export function profileActions(logs: ExecutionLog[]): { type: string; averageMs: number; maxMs: number; count: number }[] {
  const byType = new Map<string, { total: number; maxMs: number; count: number }>();
  for (const { actionType, durationMs } of logs.flatMap((l) => l.actionTimings ?? [])) {
    const entry = byType.get(actionType) ?? { total: 0, maxMs: 0, count: 0 };
    byType.set(actionType, { total: entry.total + durationMs, maxMs: Math.max(entry.maxMs, durationMs), count: entry.count + 1 });
  }
  return [...byType]
    .map(([type, { total, maxMs, count }]) => ({ type, averageMs: total / count, maxMs, count }))
    .sort((a, b) => b.averageMs - a.averageMs);
}
