import React from 'react';
import { useAnalyticsStore } from '../../store/analyticsStore';
import { theme } from '../../styles/theme';

export const ActionProfiler: React.FC = () => {
  const { logs } = useAnalyticsStore();

  // Aggregate action timings across all logs
  const actionStats = new Map<string, { totalMs: number; count: number; maxMs: number }>();

  for (const log of logs) {
    if (!log.actionTimings) continue;
    for (const at of log.actionTimings) {
      const existing = actionStats.get(at.actionType) || { totalMs: 0, count: 0, maxMs: 0 };
      existing.totalMs += at.durationMs;
      existing.count++;
      existing.maxMs = Math.max(existing.maxMs, at.durationMs);
      actionStats.set(at.actionType, existing);
    }
  }

  const sorted = Array.from(actionStats.entries())
    .map(([type, stats]) => ({
      type,
      avgMs: Math.round(stats.totalMs / stats.count),
      maxMs: stats.maxMs,
      count: stats.count,
    }))
    .sort((a, b) => b.avgMs - a.avgMs);

  const maxAvg = sorted[0]?.avgMs || 1;

  return (
    <div style={{
      background: theme.bgPanel,
      border: `1px solid ${theme.border}`,
      borderRadius: 6,
      overflow: 'hidden',
    }}>
      <div style={{ padding: '8px 12px', borderBottom: `1px solid ${theme.border}` }}>
        <span style={{ color: theme.textBright, fontSize: 13, fontWeight: 600 }}>Action Profiler</span>
      </div>

      {sorted.length === 0 ? (
        <div style={{ padding: 16, color: theme.textMuted, fontSize: 12, fontStyle: 'italic' }}>
          No profiling data yet. Run macros to collect timing data.
        </div>
      ) : (
        <div style={{ padding: 8 }}>
          {sorted.slice(0, 15).map(item => (
            <div key={item.type} style={{ marginBottom: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                <span style={{ color: theme.text }}>{item.type}</span>
                <span style={{ color: theme.textDim }}>
                  avg {item.avgMs}ms | max {item.maxMs}ms | {item.count}x
                </span>
              </div>
              <div style={{ height: 4, background: theme.bgActive, borderRadius: 2, marginTop: 2 }}>
                <div style={{
                  height: '100%',
                  width: `${(item.avgMs / maxAvg) * 100}%`,
                  background: item.avgMs > 1000 ? theme.error : item.avgMs > 200 ? theme.warning : theme.accent,
                  borderRadius: 2,
                }} />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
