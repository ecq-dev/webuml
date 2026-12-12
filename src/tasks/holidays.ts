import { tr } from '../i18n'
import type { CalendarDay, HolidayCountry } from '../types'
import { dayOf, isWeekend, weekdayOf } from './gantt'

// The days off of the task list: Saturdays and Sundays, the public holidays of a country (worked out here, no data to fetch), and the days the people of the project
// set (a day off, or a day worked that would have been off). A day off is not counted in the bar of the Gantt chart.

export const COUNTRIES: HolidayCountry[] = ['jp', 'us', 'uk', 'none']
export const DEFAULT_COUNTRY: HolidayCountry = 'jp'
export const MAX_CALENDAR = 366
export const countryLabel = (c: HolidayCountry): string => ({ jp: tr('日本'), us: tr('アメリカ(連邦)'), uk: tr('イギリス(イングランド・ウェールズ)'), none: tr('祝日なし') })[c]

const MS = 86_400_000
const ymd = (y: number, m: number, d: number): number => Math.round(Date.UTC(y, m - 1, d) / MS)
// The n-th (1-based) given weekday (0 = Sunday) of a month.
const nth = (y: number, m: number, wd: number, n: number): number => {
  const first = ymd(y, m, 1)
  return first + ((wd - weekdayOf(first) + 7) % 7) + (n - 1) * 7
}
const lastWeekday = (y: number, m: number, wd: number): number => {
  const last = ymd(y, m + 1, 0)
  return last - ((weekdayOf(last) - wd + 7) % 7)
}
const yearOf = (day: number): number => new Date(day * MS).getUTCFullYear()

type Holidays = Map<number, string>

// The public holidays of Japan for the years 2000 to 2099 (the equinoxes follow the usual formula; other years have none).
function japan(y: number): Holidays {
  const h: Holidays = new Map()
  if (y < 2000 || y > 2099) return h
  const add = (day: number, name: string) => h.set(day, name)
  const k = Math.floor((y - 1980) / 4)
  add(ymd(y, 1, 1), tr('元日'))
  add(nth(y, 1, 1, 2), tr('成人の日'))
  add(ymd(y, 2, 11), tr('建国記念の日'))
  if (y >= 2020) add(ymd(y, 2, 23), tr('天皇誕生日'))
  if (y <= 2018) add(ymd(y, 12, 23), tr('天皇誕生日'))
  add(ymd(y, 3, Math.floor(20.8431 + 0.242194 * (y - 1980) - k)), tr('春分の日'))
  add(ymd(y, 4, 29), y >= 2007 ? tr('昭和の日') : tr('みどりの日'))
  add(ymd(y, 5, 3), tr('憲法記念日'))
  if (y >= 2007) add(ymd(y, 5, 4), tr('みどりの日'))
  add(ymd(y, 5, 5), tr('こどもの日'))
  // The Olympic years moved three holidays.
  add(y === 2020 ? ymd(y, 7, 23) : y === 2021 ? ymd(y, 7, 22) : y >= 2003 ? nth(y, 7, 1, 3) : ymd(y, 7, 20), tr('海の日'))
  if (y >= 2016) add(y === 2020 ? ymd(y, 8, 10) : y === 2021 ? ymd(y, 8, 8) : ymd(y, 8, 11), tr('山の日'))
  add(y >= 2003 ? nth(y, 9, 1, 3) : ymd(y, 9, 15), tr('敬老の日'))
  add(ymd(y, 9, Math.floor(23.2488 + 0.242194 * (y - 1980) - k)), tr('秋分の日'))
  add(y === 2020 ? ymd(y, 7, 24) : y === 2021 ? ymd(y, 7, 23) : nth(y, 10, 1, 2), y >= 2020 ? tr('スポーツの日') : tr('体育の日'))
  add(ymd(y, 11, 3), tr('文化の日'))
  add(ymd(y, 11, 23), tr('勤労感謝の日'))
  if (y === 2019) {
    add(ymd(y, 4, 30), tr('休日(天皇の即位)'))
    add(ymd(y, 5, 1), tr('休日(天皇の即位)'))
    add(ymd(y, 10, 22), tr('即位礼正殿の儀'))
  }
  // A holiday on a Sunday is made up on the next day that is not a holiday.
  for (const day of [...h.keys()].sort((a, b) => a - b)) {
    if (weekdayOf(day) !== 0) continue
    let d = day + 1
    while (h.has(d)) d++
    add(d, tr('振替休日'))
  }
  // A day between two holidays is a holiday too (not a Sunday).
  for (let d = ymd(y, 1, 2); d < ymd(y, 12, 31); d++) {
    if (!h.has(d) && weekdayOf(d) !== 0 && h.has(d - 1) && h.has(d + 1)) add(d, tr('国民の休日'))
  }
  return h
}

// The federal holidays of the United States; one that falls on a Saturday is kept on the Friday, on a Sunday on the Monday.
function unitedStates(y: number): Holidays {
  const h: Holidays = new Map()
  const fixed = (day: number, name: string) => {
    const w = weekdayOf(day)
    h.set(w === 6 ? day - 1 : w === 0 ? day + 1 : day, w === 6 || w === 0 ? `${name} (observed)` : name)
  }
  fixed(ymd(y, 1, 1), "New Year's Day")
  h.set(nth(y, 1, 1, 3), 'Martin Luther King Jr. Day')
  h.set(nth(y, 2, 1, 3), "Presidents' Day")
  h.set(lastWeekday(y, 5, 1), 'Memorial Day')
  if (y >= 2021) fixed(ymd(y, 6, 19), 'Juneteenth')
  fixed(ymd(y, 7, 4), 'Independence Day')
  h.set(nth(y, 9, 1, 1), 'Labor Day')
  h.set(nth(y, 10, 1, 2), 'Columbus Day')
  fixed(ymd(y, 11, 11), 'Veterans Day')
  h.set(nth(y, 11, 4, 4), 'Thanksgiving')
  fixed(ymd(y, 12, 25), 'Christmas Day')
  // New Year's Day of the next year on a Saturday is kept on this December 31.
  if (weekdayOf(ymd(y + 1, 1, 1)) === 6) h.set(ymd(y, 12, 31), "New Year's Day (observed)")
  return h
}

// Easter Sunday (the Gregorian computus).
function easter(y: number): number {
  const a = y % 19
  const b = Math.floor(y / 100)
  const c = y % 100
  const d = Math.floor(b / 4)
  const e = b % 4
  const f = Math.floor((b + 8) / 25)
  const g = Math.floor((b - f + 1) / 3)
  const hh = (19 * a + b - d - g + 15) % 30
  const i = Math.floor(c / 4)
  const k = c % 4
  const l = (32 + 2 * e + 2 * i - hh - k) % 7
  const m = Math.floor((a + 11 * hh + 22 * l) / 451)
  const month = Math.floor((hh + l - 7 * m + 114) / 31)
  const day = ((hh + l - 7 * m + 114) % 31) + 1
  return ymd(y, month, day)
}

// The bank holidays of England and Wales; one on a weekend is made up on the next weekday.
function unitedKingdom(y: number): Holidays {
  const h: Holidays = new Map()
  const free = (day: number): number => {
    let d = day
    while (isWeekend(d) || h.has(d)) d++
    return d
  }
  const e = easter(y)
  h.set(free(ymd(y, 1, 1)), "New Year's Day")
  h.set(e - 2, 'Good Friday')
  h.set(e + 1, 'Easter Monday')
  // The royal events of the years moved or added some.
  h.set(y === 2020 ? ymd(y, 5, 8) : y === 2023 ? ymd(y, 5, 8) : nth(y, 5, 1, 1), y === 2023 ? 'Coronation Bank Holiday' : 'Early May Bank Holiday')
  if (y === 2023) h.set(nth(y, 5, 1, 1), 'Early May Bank Holiday')
  h.set(y === 2022 ? ymd(y, 6, 2) : lastWeekday(y, 5, 1), 'Spring Bank Holiday')
  if (y === 2022) h.set(ymd(y, 6, 3), 'Platinum Jubilee Bank Holiday')
  h.set(lastWeekday(y, 8, 1), 'Summer Bank Holiday')
  h.set(free(ymd(y, 12, 25)), 'Christmas Day')
  h.set(free(ymd(y, 12, 26)), 'Boxing Day')
  return h
}

const BUILD: Record<HolidayCountry, (y: number) => Holidays> = { jp: japan, us: unitedStates, uk: unitedKingdom, none: () => new Map() }
const cache = new Map<string, Holidays>()
// The public holidays of a country in a year: day number -> name.
export function holidaysOf(country: HolidayCountry, year: number): Holidays {
  // The names follow the language, so the cache is told apart by it.
  const key = `${country}:${year}:${tr('元日')}`
  let h = cache.get(key)
  if (!h) cache.set(key, (h = BUILD[country](year)))
  return h
}

export type DayKind = 'work' | 'weekend' | 'holiday' | 'custom-off' | 'custom-work'
export interface DayInfo {
  off: boolean
  kind: DayKind
  // The name of the holiday, or what the people of the project wrote.
  name: string
}
export interface Calendar {
  info: (day: number) => DayInfo
  isOff: (day: number) => boolean
}
// The days the people set win over the public holidays, and those over the weekend.
export function calendarOf(d: { holidayCountry?: HolidayCountry; calendar?: CalendarDay[] } | undefined): Calendar {
  const country = d?.holidayCountry ?? DEFAULT_COUNTRY
  const custom = new Map<number, CalendarDay>()
  for (const c of d?.calendar ?? []) custom.set(dayOf(c.date), c)
  const info = (day: number): DayInfo => {
    const c = custom.get(day)
    if (c) return c.kind === 'off' ? { off: true, kind: 'custom-off', name: c.name } : { off: false, kind: 'custom-work', name: c.name }
    const name = holidaysOf(country, yearOf(day)).get(day)
    if (name) return { off: true, kind: 'holiday', name }
    return isWeekend(day) ? { off: true, kind: 'weekend', name: '' } : { off: false, kind: 'work', name: '' }
  }
  return { info, isOff: (day) => info(day).off }
}
