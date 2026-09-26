import React, { useEffect } from 'react';
import { useAnalyticsStore } from '../../store/analyticsStore';
import { ExecutionLog } from './ExecutionLog';
import { UsageCharts } from './UsageCharts';
import { ActionProfiler } from './ActionProfiler';
import { theme } from '../../styles/theme';

interface DashboardProps {
  onNavigateToMacro?: (macroId: string) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({ onNavigateToMacro }) => {
  const { refresh } = useAnalyticsStore();

  useEffect(() => {
    refresh();
  }, []);

  return (
    <div style={{
      padding: 16,
      height: '100%',
      overflowY: 'auto',
      background: theme.bg,
    }}>
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        marginBottom: 16,
      }}>
        <h2 style={{ color: theme.textBright, margin: 0, fontSize: 18 }}>Analytics Dashboard</h2>
        <button onClick={refresh} style={{
          background: theme.bgPanel,
          color: theme.text,
          border: `1px solid ${theme.borderLight}`,
          borderRadius: 4,
          padding: '4px 12px',
          cursor: 'pointer',
          fontSize: 12,
        }}>
          Refresh
        </button>
      </div>

      <UsageCharts onNavigateToMacro={onNavigateToMacro} />

      <div style={{ marginTop: 16 }}>
        <ExecutionLog onNavigateToMacro={onNavigateToMacro} />
      </div>

      <div style={{ marginTop: 16 }}>
        <ActionProfiler />
      </div>
    </div>
  );
};
