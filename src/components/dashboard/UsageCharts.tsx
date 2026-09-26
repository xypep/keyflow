import React from 'react';
import { useAnalyticsStore } from '../../store/analyticsStore';
import { theme } from '../../styles/theme';

interface Props {
  onNavigateToMacro?: (macroId: string) => void;
}

export const UsageCharts: React.FC<Props> = ({ onNavigateToMacro }) => {
  const { stats, dailyCounts } = useAnalyticsStore();

  const totalRuns = stats.reduce((sum, s) => sum + s.totalRuns, 0);
  const totalErrors = stats.reduce((sum, s) => sum + s.errorCount, 0);
  const errorRate = totalRuns > 0 ? ((totalErrors / totalRuns) * 100).toFixed(1) : '0';

  const maxDaily = Math.max(...dailyCounts.map(d => d.count), 1);

  return (
    <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
      {/* Summary cards */}
      <div style={cardStyle}>
        <div style={{ color: theme.textDim, fontSize: 11 }}>Total Runs</div>
        <div style={{ color: theme.textAccent, fontSize: 24, fontWeight: 700 }}>{totalRuns}</div>
      </div>
      <div style={cardStyle}>
        <div style={{ color: theme.textDim, fontSize: 11 }}>Macros Used</div>
        <div style={{ color: theme.success, fontSize: 24, fontWeight: 700 }}>{stats.length}</div>
      </div>
      <div style={cardStyle}>
        <div style={{ color: theme.textDim, fontSize: 11 }}>Error Rate</div>
        <div style={{ color: totalErrors > 0 ? theme.error : theme.success, fontSize: 24, fontWeight: 700 }}>
          {errorRate}%
        </div>
      </div>

      {/* Daily activity bar chart */}
      <div style={{ ...cardStyle, flex: '1 1 300px' }}>
        <div style={{ color: theme.textDim, fontSize: 11, marginBottom: 8 }}>Last 7 Days</div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 60 }}>
          {dailyCounts.map(d => (
            <div key={d.date} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
              <div style={{
                width: '100%',
                height: Math.max(2, (d.count / maxDaily) * 50),
                background: theme.accent,
                borderRadius: '2px 2px 0 0',
              }} />
              <div style={{ color: theme.textMuted, fontSize: 8, marginTop: 2 }}>
                {d.date.slice(5)}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Top macros */}
      {stats.length > 0 && (
        <div style={{ ...cardStyle, flex: '1 1 200px' }}>
          <div style={{ color: theme.textDim, fontSize: 11, marginBottom: 6 }}>Most Used</div>
          {stats.slice(0, 5).map(s => {
            const pct = (s.totalRuns / (stats[0]?.totalRuns || 1)) * 100;
            return (
              <div key={s.macroId} style={{ marginBottom: 4 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                  <span
                    onClick={() => onNavigateToMacro?.(s.macroId)}
                    style={{ color: theme.textAccent, cursor: onNavigateToMacro ? 'pointer' : 'default' }}
                  >{s.macroName}</span>
                  <span style={{ color: theme.textDim }}>{s.totalRuns}</span>
                </div>
                <div style={{ height: 3, background: theme.bgActive, borderRadius: 2, marginTop: 2 }}>
                  <div style={{ height: '100%', width: `${pct}%`, background: theme.accent, borderRadius: 2 }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

const cardStyle: React.CSSProperties = {
  background: theme.bgPanel,
  border: `1px solid ${theme.border}`,
  borderRadius: 6,
  padding: 12,
  minWidth: 120,
};
