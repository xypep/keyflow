import { describe, expect, it } from 'vitest'
import { dayKey, formatAgo, formatDate, formatDuration } from './format'

const at = (day: number, hour: number, minute = 0) => new Date(2027, 0, day, hour, minute).getTime()

describe('format', () => {
  it.each([[0, '0 ms'], [999, '999 ms'], [1500, '1.5 s'], [125_000, '2 min 5 s']])('%i ms as %s', (ms, text) => {
    expect(formatDuration(ms)).toBe(text)
  })

  it('uses the day of the user, not the one of UTC', () => {
    expect([dayKey(at(5, 0, 5)), dayKey(at(5, 23, 55))]).toEqual(['2027-01-05', '2027-01-05'])
  })

  it.each([
    [at(5, 12) - 30_000, 'just now'], [at(5, 11, 59), '1 min ago'], [at(5, 11, 30), '30 min ago'], [at(5, 2), '10 h ago'],
    [at(4, 23), 'yesterday'], [at(2, 12), '3 days ago'],
  ])('says how long ago', (time, text) => {
    expect(formatAgo(time, at(5, 12))).toBe(text)
  })

  it('shows the date after a week', () => {
    expect(formatAgo(at(1, 12), at(20, 12))).toBe(formatDate(at(1, 12)))
  })
})
