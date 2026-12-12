import type { GanttScale, Task } from '../types'

// The Gantt chart of the task list. A task has a start date and an effort, not an end date: the bar runs from the start for as many working days
// (Monday to Friday) as the effort needs, a person-day being `perDay` hours; a task without effort takes one day. A task without a start date has no bar.

export const GANTT_SCALES: GanttScale[] = ['day', 'week', 'month']
// Pixels a day takes at each scale.
export const DAY_PX: Record<GanttScale, number> = { day: 28, week: 12, month: 4 }

const MS = 86_400_000
// A date 'YYYY-MM-DD' as a day number (days since 1970-01-01, UTC); NaN when it is not a date.
export const dayOf = (s: string): number => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return NaN
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3])
  return new Date(t).getUTCDate() === +m[3] ? Math.round(t / MS) : NaN
}
export const dateOf = (day: number): string => new Date(day * MS).toISOString().slice(0, 10)
// 0 = Sunday ... 6 = Saturday (1970-01-01 was a Thursday).
export const weekdayOf = (day: number): number => (((day + 4) % 7) + 7) % 7
export const isWeekend = (day: number): boolean => weekdayOf(day) % 6 === 0
export const todayDay = (): number => {
  const n = new Date()
  return Math.round(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) / MS)
}

export interface Span {
  start: number
  // The last day of the bar (inclusive).
  end: number
  // How much of the last day the bar takes (0 to 1; the whole day when not given): the length follows the hours, so 5.5 days is shorter than 6.
  last?: number
}
// The working days a task takes, as the hours are (not rounded up): a task without effort takes one day.
export const workDaysOf = (t: Pick<Task, 'hours'>, perDay: number): number => (t.hours !== null && t.hours > 0 && perDay > 0 ? t.hours / perDay : 1)

export function spanOf(t: Pick<Task, 'start' | 'hours'>, perDay: number, isOff: (day: number) => boolean = isWeekend): Span | null {
  const start = dayOf(t.start)
  if (Number.isNaN(start)) return null
  let left = workDaysOf(t, perDay)
  // Count the working days from the start (a start on a weekend counts from the next Monday, the bar still begins on the start); weekend days in between are whole days.
  for (let d = start; ; d++) {
    // (a calendar that is all days off ends the count after ten years)
    if (d - start > 3650) return { start, end: d, last: 1 }
    if (isOff(d)) continue
    if (left <= 1 + 1e-9) return { start, end: d, last: Math.min(1, Math.max(left, 0.01)) }
    left--
  }
}
// The days a bar is long, as drawn.
export const lengthOf = (s: Span): number => s.end - s.start + (s.last ?? 1)

// The days the chart shows: from the first start to the last end, today included, with a margin, and from a Monday to a Sunday.
export function rangeOf(spans: Span[], today: number): Span {
  let lo = today
  let hi = today
  for (const s of spans) {
    lo = Math.min(lo, s.start)
    hi = Math.max(hi, s.end)
  }
  lo -= 3
  hi += 7
  lo -= (weekdayOf(lo) + 6) % 7
  hi += (7 - weekdayOf(hi)) % 7
  return { start: lo, end: hi }
}

// The marks of the header: the first of each month, and the days that are labelled at the scale (every day / each Monday / none).
export const monthStart = (day: number): boolean => new Date(day * MS).getUTCDate() === 1
export const dayNumber = (day: number): number => new Date(day * MS).getUTCDate()
export const monthLabel = (day: number): string => {
  const d = new Date(day * MS)
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}
