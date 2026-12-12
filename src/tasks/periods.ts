import { uid } from '../util'
import { dateOf, dayOf, isWeekend, spanOf } from './gantt'
import type { Task, TaskPeriod } from '../types'

// The planned periods of a task: one task can be planned in several stretches, each with a start and an end (both needed). The effort stays one figure of the task.
// While a task has periods, its start is the earliest start of them, so that sorting, the CSV and the figures keep working.

export const MAX_PERIODS = 50
export const periodsOf = (t: Pick<Task, 'periods'>): TaskPeriod[] => t.periods ?? []
export const newPeriod = (o: Partial<TaskPeriod> = {}): TaskPeriod => ({ id: uid(), start: '', end: '', ...o })

// The periods in order of start; the earliest start.
export const sortPeriods = (ps: TaskPeriod[]): TaskPeriod[] => [...ps].sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
export const earliestStart = (ps: TaskPeriod[]): string => (ps.length ? sortPeriods(ps)[0].start : '')

// The task with its periods replaced; none leaves the task with the start it has.
export function withPeriods(t: Task, periods: TaskPeriod[]): Task {
  const { periods: _drop, ...rest } = t
  if (!periods.length) return rest
  const sorted = sortPeriods(periods)
  return { ...rest, periods: sorted, start: sorted[0].start }
}

// The first period of a task that had none: from its start (today when it has none) to the day its effort ends.
export function firstPeriod(t: Task, today: string, perDay: number, isOff?: (day: number) => boolean): TaskPeriod {
  const start = t.start || today
  const span = spanOf({ start, hours: t.hours }, perDay, isOff)
  return newPeriod({ start, end: span ? dateOf(span.end) : start })
}
// The period after the last one: the day after it, one day long.
export function nextPeriod(ps: TaskPeriod[], today: string): TaskPeriod {
  const last = ps.length ? sortPeriods(ps)[ps.length - 1].end : ''
  const d = dayOf(last)
  const start = Number.isNaN(d) ? today : dateOf(d + 1)
  return newPeriod({ start, end: start })
}

export type DragMode = 'move' | 'start' | 'end'
// The working days (not off) from the first to the last day, both included.
export function workDaysIn(start: number, end: number, isOff: (day: number) => boolean = isWeekend): number {
  let n = 0
  for (let d = start; d <= end; d++) if (!isOff(d)) n++
  return n
}
// The nearest working day from `day`, looking forward (or back); the day itself when the calendar has no working day nearby.
function snap(day: number, dir: 1 | -1, isOff: (day: number) => boolean): number {
  for (let d = day, n = 0; n < 400; d += dir, n++) if (!isOff(d)) return d
  return day
}
// The first and last day (day numbers) of a bar dragged by `delta` days. Days off take no effort, so the bar keeps its working days:
// moved across a holiday it gets longer (the holiday is inside it), and an end never rests on a day off.
export function draggedSpan(start: number, end: number, mode: DragMode, delta: number, isOff: (day: number) => boolean = isWeekend): { start: number; end: number } {
  const dir = delta < 0 ? -1 : 1
  if (mode === 'move') {
    const s = snap(start + delta, dir, isOff)
    let left = Math.max(1, workDaysIn(start, end, isOff))
    let e = s
    for (let n = 0; n < 4000; e++, n++) {
      if (isOff(e)) continue
      if (--left <= 0) break
    }
    return { start: s, end: Math.max(s, e) }
  }
  if (mode === 'start') {
    return { start: Math.min(snap(start + delta, dir, isOff), end), end }
  }
  return { start, end: Math.max(start, snap(end + delta, dir, isOff)) }
}
// The task with the period of a bar set to these days. A task that had no periods (its bar came from the start and the effort) gets this one as its first.
export function withPeriodSet(t: Task, barId: string, start: string, end: string): Task {
  const cur = periodsOf(t)
  const next = cur.some((p) => p.id === barId) ? cur.map((p) => (p.id === barId ? { ...p, start, end } : p)) : cur.length ? cur : [newPeriod({ start, end })]
  return withPeriods(t, next)
}
