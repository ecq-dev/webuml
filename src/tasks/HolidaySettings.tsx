import { useEffect, useMemo, useState } from 'react'
import type { Commit } from '../diagrams/types'
import { tr } from '../i18n'
import type { CalendarDay, HolidayCountry, TasklistDiagram } from '../types'
import { dateOf } from './gantt'
import { COUNTRIES, countryLabel, DEFAULT_COUNTRY, holidaysOf, MAX_CALENDAR } from './holidays'
import { normalizeCalendar } from './model'
import { todayText } from './work'

// The panel for the days off of the task list: the country whose public holidays are days off, and the days the people of the project set
// (a day off, or a day worked that would have been off). The public holidays of the year are listed so that what is recognised can be seen.
export function HolidaysPanel({ diagram, commit, x, y, onClose }: { diagram: TasklistDiagram; commit: Commit; x: number; y: number; onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])
  const country = diagram.holidayCountry ?? DEFAULT_COUNTRY
  const days = diagram.calendar ?? []
  const [year, setYear] = useState(() => new Date().getFullYear())
  const holidays = useMemo(() => [...holidaysOf(country, year)].sort((a, b) => a[0] - b[0]), [country, year])
  const setView = (patch: Partial<TasklistDiagram>) =>
    commit((p) => ({ ...p, diagrams: p.diagrams.map((d) => (d.id === diagram.id && d.type === 'tasklist' ? { ...d, ...patch } : d)) }), 'tl-calendar')
  const setDays = (next: CalendarDay[]) => setView({ calendar: next.length ? next : undefined })
  // A date can be set once (a date already set cannot be chosen for another line).
  const patch = (i: number, p: Partial<CalendarDay>) => setDays(days.map((c, j) => (j === i ? { ...c, ...p } : c)))
  const taken = new Set(days.map((c) => c.date))
  const add = () => {
    let d = todayText()
    // The first date from today that is not set yet.
    for (let n = 0; taken.has(d) && n < 400; n++) d = dateOf(Date.parse(d + 'T00:00:00Z') / 86_400_000 + 1)
    setDays(normalizeCalendar([...days, { date: d, kind: 'off', name: '' }]))
  }
  const width = Math.min(420, window.innerWidth - 16)
  const left = Math.max(8, Math.min(x - 24, window.innerWidth - width - 8))
  return (
    <>
      <div className="menu-scrim" onPointerDown={onClose} />
      <div className="task-bubble task-holidays" role="dialog" aria-label={tr('休日の設定')} style={{ left, top: y + 10, width, maxHeight: `calc(100vh - ${y + 20}px)`, overflow: 'auto' }}>
        <b>{tr('休日の設定')}</b>
        <p className="dim">{tr('土曜・日曜と祝日は休日です。ガントチャートの棒には、休日を数えません。')}</p>
        <label className="f">
          {tr('祝日の国')}
          <select value={country} onChange={(e) => setView({ holidayCountry: e.target.value === DEFAULT_COUNTRY ? undefined : (e.target.value as HolidayCountry) })}>
            {COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {countryLabel(c)}
              </option>
            ))}
          </select>
        </label>
        {country !== 'none' && (
          <details>
            <summary>{tr('{year}年の祝日を見る({n}日)', { year, n: holidays.length })}</summary>
            <div className="row">
              <button className="btn" onClick={() => setYear(year - 1)} aria-label={tr('前の年')}>
                ‹
              </button>
              <b>{year}</b>
              <button className="btn" onClick={() => setYear(year + 1)} aria-label={tr('次の年')}>
                ›
              </button>
            </div>
            <ul className="hol-list">
              {holidays.length === 0 && <li className="dim">{tr('この年の祝日のデータはありません')}</li>}
              {holidays.map(([d, name]) => (
                <li key={d}>
                  <span className="dim">{dateOf(d)}</span>
                  {name}
                </li>
              ))}
            </ul>
          </details>
        )}
        <b>{tr('日を指定する')}</b>
        <p className="dim">{tr('休日: 祝日でない日を休みにします。稼働日: 土日や祝日に働く日にします。')}</p>
        {days.map((c, i) => (
          <div key={i} className="hol-row">
            <input type="date" value={c.date} onChange={(e) => e.target.value && !taken.has(e.target.value) && patch(i, { date: e.target.value })} aria-label={tr('日付')} />
            <select value={c.kind} onChange={(e) => patch(i, { kind: e.target.value as CalendarDay['kind'] })} aria-label={tr('種類')}>
              <option value="off">{tr('休日')}</option>
              <option value="work">{tr('稼働日')}</option>
            </select>
            <input value={c.name} placeholder={tr('名前(任意)')} maxLength={40} onChange={(e) => patch(i, { name: e.target.value })} aria-label={tr('名前(任意)')} />
            <button className="btn" onClick={() => setDays(days.filter((_, j) => j !== i))} aria-label={tr('この日を削除')} title={tr('この日を削除')}>
              ×
            </button>
          </div>
        ))}
        <div className="row">
          <button className="btn" disabled={days.length >= MAX_CALENDAR} onClick={add}>
            {tr('日を追加')}
          </button>
        </div>
      </div>
    </>
  )
}
