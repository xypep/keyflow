import { create } from 'zustand'
import { loadLogs, onLogsChanged, type ExecutionLog } from '../services/analyticsService'

/** All stored runs, the oldest first. Follows every new run. */
export const useAnalyticsStore = create<{ logs: ExecutionLog[] }>(() => ({ logs: loadLogs() }))

onLogsChanged(() => useAnalyticsStore.setState({ logs: loadLogs() }))
