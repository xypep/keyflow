import { create } from 'zustand';
import { ExecutionLog, MacroStats, getExecutionLogs, getMacroStats, getExecutionsOverTime } from '../services/analyticsService';

interface AnalyticsStore {
  logs: ExecutionLog[];
  stats: MacroStats[];
  dailyCounts: { date: string; count: number }[];
  filterMacroId: string | null;
  refresh: () => void;
  setFilter: (macroId: string | null) => void;
}

export const useAnalyticsStore = create<AnalyticsStore>((set, get) => ({
  logs: [],
  stats: [],
  dailyCounts: [],
  filterMacroId: null,

  refresh: () => {
    const filter = get().filterMacroId;
    set({
      logs: getExecutionLogs(filter || undefined),
      stats: getMacroStats(),
      dailyCounts: getExecutionsOverTime(7),
    });
  },

  setFilter: (macroId) => {
    set({ filterMacroId: macroId });
    const newFilter = macroId;
    set({
      logs: getExecutionLogs(newFilter || undefined),
    });
  },
}));
