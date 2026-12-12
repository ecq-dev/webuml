import { describe, expect, it } from 'vitest'
import { dateOf, dayOf, spanOf } from './gantt'
import { calendarOf, holidaysOf } from './holidays'
import { normalizeCalendar, normalizeTasklist } from './model'

const dates = (c: 'jp' | 'us' | 'uk', y: number) => [...holidaysOf(c, y).keys()].sort((a, b) => a - b).map(dateOf)

describe('public holidays', () => {
  it('Japan 2024: the fixed days, Happy Monday days, equinoxes and the substitutes', () => {
    expect(dates('jp', 2024)).toEqual([
      '2024-01-01',
      '2024-01-08',
      '2024-02-11',
      '2024-02-12',
      '2024-02-23',
      '2024-03-20',
      '2024-04-29',
      '2024-05-03',
      '2024-05-04',
      '2024-05-05',
      '2024-05-06',
      '2024-07-15',
      '2024-08-11',
      '2024-08-12',
      '2024-09-16',
      '2024-09-22',
      '2024-09-23',
      '2024-10-14',
      '2024-11-03',
      '2024-11-04',
      '2024-11-23',
    ])
  })

  it('Japan: the citizens holiday, the era changes and the Olympic years', () => {
    const y2019 = dates('jp', 2019)
    for (const d of ['2019-04-30', '2019-05-01', '2019-05-02', '2019-10-22']) expect(y2019).toContain(d)
    expect(y2019).not.toContain('2019-02-23')
    expect(dates('jp', 2018)).toContain('2018-12-23')
    expect(dates('jp', 2026)).toContain('2026-09-22') // between the Respect for the Aged Day and the equinox
    expect(dates('jp', 2026)).toContain('2026-05-06') // May 3 is a Sunday: made up after May 4 and 5
    const y2020 = dates('jp', 2020)
    for (const d of ['2020-07-23', '2020-07-24', '2020-08-10', '2020-02-24']) expect(y2020).toContain(d)
    expect(y2020).not.toContain('2020-10-12')
    expect(dates('jp', 1999)).toEqual([])
  })

  it('the United States: observed days and Thanksgiving', () => {
    const y = dates('us', 2026)
    expect(y).toContain('2026-07-03') // July 4 is a Saturday
    expect(y).toContain('2026-11-26')
    expect(y).toContain('2026-09-07')
    expect(dates('us', 2022)).toContain('2022-12-26') // Christmas on a Sunday
    expect(dates('us', 2021)).toContain('2021-12-31') // New Year's Day 2022 is a Saturday
  })

  it('the United Kingdom: Easter and the made-up days', () => {
    const y = dates('uk', 2026)
    for (const d of ['2026-04-03', '2026-04-06', '2026-05-04', '2026-05-25', '2026-08-31', '2026-12-25', '2026-12-28']) expect(y).toContain(d)
    expect(dates('uk', 2022)).toEqual(expect.arrayContaining(['2022-06-02', '2022-06-03', '2022-12-27']))
    expect(dates('uk', 2024)).toContain('2024-03-29') // Good Friday
  })
})

describe('the calendar of the task list', () => {
  const day = dayOf
  it('weekends, public holidays and the days set, in that order of strength', () => {
    const cal = calendarOf({
      calendar: [
        { date: '2026-12-05', kind: 'work', name: '休日出勤' },
        { date: '2026-12-09', kind: 'off', name: '創立記念' },
        { date: '2026-01-01', kind: 'work', name: '' },
      ],
    })
    expect(cal.info(day('2026-12-05'))).toMatchObject({ off: false, kind: 'custom-work', name: '休日出勤' })
    expect(cal.info(day('2026-12-06'))).toMatchObject({ off: true, kind: 'weekend' })
    expect(cal.info(day('2026-12-09'))).toMatchObject({ off: true, kind: 'custom-off', name: '創立記念' })
    expect(cal.info(day('2026-12-10')).off).toBe(false)
    expect(cal.info(day('2026-01-01')).off).toBe(false) // a holiday worked
    expect(cal.info(day('2026-01-02'))).toMatchObject({ off: false, kind: 'work' })
    expect(cal.info(day('2026-02-11'))).toMatchObject({ off: true, kind: 'holiday' })
  })

  it('Japan is the default country, and none turns the holidays off', () => {
    expect(calendarOf(undefined).isOff(day('2026-02-11'))).toBe(true)
    expect(calendarOf({ holidayCountry: 'none' }).isOff(day('2026-02-11'))).toBe(false)
    expect(calendarOf({ holidayCountry: 'us' }).isOff(day('2026-07-03'))).toBe(true)
  })

  it('bars do not count the days off', () => {
    // Tuesday April 28, 2026, three days: the 29th is a holiday in Japan.
    const t = { start: '2026-04-28', hours: 24 }
    expect(dateOf(spanOf(t, 8)!.end)).toBe('2026-04-30')
    expect(dateOf(spanOf(t, 8, calendarOf(undefined).isOff)!.end)).toBe('2026-05-01')
    // a Saturday set as a working day counts
    const sat = calendarOf({ calendar: [{ date: '2026-05-02', kind: 'work', name: '' }] })
    expect(dateOf(spanOf({ start: '2026-05-01', hours: 16 }, 8, sat.isOff)!.end)).toBe('2026-05-02')
  })

  it('keeps one entry for a date, in date order, and drops bad ones', () => {
    const list = normalizeCalendar([
      { date: '2026-12-09', kind: 'off', name: 'b' },
      { date: '2026-12-01', kind: 'work', name: 'a' },
      { date: '2026-12-09', kind: 'work', name: 'c' },
      { date: 'x', kind: 'off' },
      { date: '2026-12-02', kind: 'maybe' },
      null,
    ])
    expect(list).toEqual([
      { date: '2026-12-01', kind: 'work', name: 'a' },
      { date: '2026-12-09', kind: 'work', name: 'c' },
    ])
  })

  it('keeps the country and the days through saving', () => {
    const base = { id: 'x', name: 'n' }
    expect(normalizeTasklist({ holidayCountry: 'uk', calendar: [{ date: '2026-12-09', kind: 'off', name: 'z' }] }, base)).toMatchObject({
      holidayCountry: 'uk',
      calendar: [{ date: '2026-12-09', kind: 'off', name: 'z' }],
    })
    const plain = normalizeTasklist({ holidayCountry: 'jp', calendar: [] }, base)
    expect(plain.holidayCountry).toBeUndefined()
    expect(plain.calendar).toBeUndefined()
  })
})
