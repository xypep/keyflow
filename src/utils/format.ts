const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

export const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? '' : 's'}`

export const formatDuration = (ms: number): string =>
  ms < 1000 ? `${Math.round(ms)} ms` : ms < MINUTE ? `${(ms / 1000).toFixed(1)} s` : `${Math.floor(ms / MINUTE)} min ${Math.round((ms % MINUTE) / 1000)} s`

/** The calendar day where the user is, "2027-01-31" */
export function dayKey(time: number): string {
  const d = new Date(time)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const formatTime = (time: number): string =>
  new Date(time).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })

export const formatDate = (time: number): string =>
  new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** "4 min ago", "yesterday", from a week on the date */
export function formatAgo(time: number, now = Date.now()): string {
  const age = now - time
  if (age < MINUTE) return 'just now'
  if (age < HOUR) return `${Math.floor(age / MINUTE)} min ago`
  if (dayKey(time) === dayKey(now)) return `${Math.floor(age / HOUR)} h ago`
  const days = Math.round((Date.parse(dayKey(now)) - Date.parse(dayKey(time))) / DAY)
  return days === 1 ? 'yesterday' : days < 7 ? `${days} days ago` : formatDate(time)
}
