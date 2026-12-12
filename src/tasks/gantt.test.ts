import { describe, expect, it } from 'vitest'
import { dateOf, dayOf, isWeekend, lengthOf, rangeOf, spanOf, weekdayOf, workDaysOf } from './gantt'
import { normalizeTasklist } from './model'

const d = (s: string) => dayOf(s)

describe('gantt', () => {
  it('reads dates and finds the weekday', () => {
    expect(dateOf(d('2026-12-06'))).toBe('2026-12-06')
    expect(Number.isNaN(d('2026-02-30'))).toBe(true)
    expect(Number.isNaN(d(''))).toBe(true)
    expect(weekdayOf(d('2026-12-07'))).toBe(1) // Monday
    expect(isWeekend(d('2026-12-05'))).toBe(true)
    expect(isWeekend(d('2026-12-04'))).toBe(false)
  })

  it('counts working days from the effort: a day is perDay hours, not rounded up', () => {
    expect(workDaysOf({ hours: null }, 8)).toBe(1)
    expect(workDaysOf({ hours: 0 }, 8)).toBe(1)
    expect(workDaysOf({ hours: 8 }, 8)).toBe(1)
    expect(workDaysOf({ hours: 8.5 }, 8)).toBeCloseTo(1.0625)
    expect(workDaysOf({ hours: 12 }, 6)).toBe(2)
  })

  it('runs the bar over working days, skipping weekends', () => {
    // Thursday + 3 days: Thu, Fri, Mon
    const s = spanOf({ start: '2026-12-03', hours: 24 }, 8)!
    expect(dateOf(s.end)).toBe('2026-12-07')
    expect(dateOf(spanOf({ start: '2026-12-07', hours: 8 }, 8)!.end)).toBe('2026-12-07')
    // started on a Saturday: the first working day is Monday
    expect(dateOf(spanOf({ start: '2026-12-05', hours: 8 }, 8)!.end)).toBe('2026-12-07')
    expect(spanOf({ start: '', hours: 8 }, 8)).toBeNull()
  })

  it('makes the bar as long as the hours: 5.5 days is shorter than 6', () => {
    const six = spanOf({ start: '2026-12-07', hours: 48 }, 8)!
    const five5 = spanOf({ start: '2026-12-07', hours: 44 }, 8)!
    expect(lengthOf(six)).toBe(6 + 2) // a week of five working days and the weekend between: Mon-Fri, then Mon
    expect(dateOf(six.end)).toBe('2026-12-14')
    expect(dateOf(five5.end)).toBe('2026-12-14')
    expect(lengthOf(five5)).toBeCloseTo(7.5)
    expect(lengthOf(spanOf({ start: '2026-12-07', hours: 4 }, 8)!)).toBe(0.5)
    expect(lengthOf(spanOf({ start: '2026-12-07', hours: 8 }, 8)!)).toBe(1)
    expect(lengthOf(spanOf({ start: '2026-12-07', hours: null }, 8)!)).toBe(1)
  })

  it('shows from a Monday to a Sunday and holds today and every bar', () => {
    const today = d('2026-12-09')
    const r = rangeOf([{ start: d('2026-12-14'), end: d('2026-12-18') }], today)
    expect(weekdayOf(r.start)).toBe(1)
    expect(weekdayOf(r.end)).toBe(0)
    expect(r.start).toBeLessThanOrEqual(today)
    expect(r.end).toBeGreaterThan(d('2026-12-18'))
    expect(rangeOf([], today).start).toBeLessThanOrEqual(today)
  })

  it('keeps the view mode of the list through saving', () => {
    const base = { id: 'x', name: 'n' }
    expect(normalizeTasklist({ viewMode: 'gantt', ganttScale: 'week' }, base)).toMatchObject({ viewMode: 'gantt', ganttScale: 'week' })
    const plain = normalizeTasklist({ viewMode: 'weird', ganttScale: 'year' }, base)
    expect(plain.viewMode).toBeUndefined()
    expect(plain.ganttScale).toBeUndefined()
  })
})
