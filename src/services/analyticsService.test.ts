import { describe, expect, it } from 'vitest'
import { getExecutionsOverTime, getSuccessRate, profileActions, type ExecutionLog } from './analyticsService'

const log = (timestamp: number, status: ExecutionLog['status'], timings: [string, number][] = []): ExecutionLog => ({
  id: String(timestamp), macroId: 'm', macroName: 'M', timestamp, durationMs: 1, status, triggerType: 'manual',
  actionTimings: timings.map(([actionType, durationMs], i) => ({ actionId: String(i), actionType, durationMs, status: 'success' })),
})

describe('analytics', () => {
  it('counts runs on the day of the user, today is the last one', () => {
    const now = new Date(2027, 2, 29, 0, 10).getTime()
    const late = new Date(2027, 2, 28, 23, 50).getTime()
    expect(getExecutionsOverTime([log(late, 'error'), log(now, 'success')], 3, now)).toEqual([
      { date: '2027-03-27', count: 0, failed: 0, durationMs: 0 }, { date: '2027-03-28', count: 1, failed: 1, durationMs: 1 }, { date: '2027-03-29', count: 1, failed: 0, durationMs: 1 },
    ])
  })

  it('leaves cancelled runs out of the success rate', () => {
    expect(getSuccessRate([log(1, 'success'), log(2, 'error'), log(3, 'cancelled')])).toBe(50)
    expect(getSuccessRate([log(3, 'cancelled')])).toBeNull()
  })

  it('profiles action types, the slowest first', () => {
    const logs = [log(1, 'success', [['pause', 100], ['copy', 10]]), log(2, 'success', [['pause', 300]])]
    expect(profileActions(logs)).toEqual([
      { type: 'pause', averageMs: 200, maxMs: 300, count: 2 }, { type: 'copy', averageMs: 10, maxMs: 10, count: 1 },
    ])
  })
})
