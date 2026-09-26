const STORAGE_KEY = 'keyflow_analytics';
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

export interface MacroStats {
  macroId: string;
  macroName: string;
  totalRuns: number;
  successCount: number;
  errorCount: number;
  avgDurationMs: number;
  lastRun: number;
}

function loadLogs(): ExecutionLog[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLogs(logs: ExecutionLog[]): void {
  // Keep only last MAX_ENTRIES
  if (logs.length > MAX_ENTRIES) {
    logs = logs.slice(-MAX_ENTRIES);
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(logs));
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

export function getExecutionLogs(macroId?: string, limit = 100): ExecutionLog[] {
  let logs = loadLogs();
  if (macroId) {
    logs = logs.filter(l => l.macroId === macroId);
  }
  return logs.slice(-limit).reverse();
}

export function getMacroStats(): MacroStats[] {
  const logs = loadLogs();
  const statsMap = new Map<string, MacroStats>();

  for (const log of logs) {
    let stats = statsMap.get(log.macroId);
    if (!stats) {
      stats = {
        macroId: log.macroId,
        macroName: log.macroName,
        totalRuns: 0,
        successCount: 0,
        errorCount: 0,
        avgDurationMs: 0,
        lastRun: 0,
      };
      statsMap.set(log.macroId, stats);
    }

    stats.totalRuns++;
    if (log.status === 'success') stats.successCount++;
    if (log.status === 'error') stats.errorCount++;
    stats.avgDurationMs = ((stats.avgDurationMs * (stats.totalRuns - 1)) + log.durationMs) / stats.totalRuns;
    if (log.timestamp > stats.lastRun) stats.lastRun = log.timestamp;
  }

  return Array.from(statsMap.values()).sort((a, b) => b.totalRuns - a.totalRuns);
}

export function getExecutionsOverTime(days = 7): { date: string; count: number }[] {
  const logs = loadLogs();
  const now = Date.now();
  const cutoff = now - days * 24 * 60 * 60 * 1000;
  const daily = new Map<string, number>();

  for (let d = 0; d < days; d++) {
    const date = new Date(now - d * 24 * 60 * 60 * 1000);
    const key = date.toISOString().slice(0, 10);
    daily.set(key, 0);
  }

  for (const log of logs) {
    if (log.timestamp < cutoff) continue;
    const key = new Date(log.timestamp).toISOString().slice(0, 10);
    daily.set(key, (daily.get(key) || 0) + 1);
  }

  return Array.from(daily.entries())
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function clearLogs(): void {
  localStorage.removeItem(STORAGE_KEY);
}
