import { useEffect, useMemo, useRef, useState } from 'react'
import { lang, tr } from '../../i18n'
import { dateOf, dayOf, DAY_PX, dayNumber, lengthOf, monthLabel, monthStart, rangeOf, spanOf, todayDay, weekdayOf, type Span } from '../../tasks/gantt'
import { actualOf, worksOf } from '../../tasks/work'
import type { Calendar } from '../../tasks/holidays'
import { formatHours } from '../../tasks/model'
import { doneOf } from '../../tasks/tasks'
import { draggedSpan, periodsOf, workDaysIn, type DragMode } from '../../tasks/periods'
import type { GanttScale, HoursUnit, Task } from '../../types'

// The width of the checkbox of the edit mode.
const SEL_W = 28
const ROW = 30
// The header is a row higher when each day is labelled with its weekday (the day scale).
const HEAD = 44
const HEAD_DAYS = 60
// The weekday of a day in the language of the app: 月, Mon, 周一.
const WEEKDAY = new Intl.DateTimeFormat(lang === 'zh' ? 'zh-CN' : lang, { weekday: lang === 'ja' ? 'narrow' : 'short', timeZone: 'UTC' })
const weekdayName = (day: number) => WEEKDAY.format(new Date(day * 86_400_000))
const WINDOW_FROM = 120
const OVERSCAN = 12

export interface GanttLine {
  name: string
  count: number
  task?: Task
}
// A column at the left of the chart: the ones chosen for the table (the columns setting), with the title first of the fixed ones.
export interface GanttCol {
  id: string
  label: string
  width: number
  cell: (t: Task) => React.ReactNode
}
interface Props {
  cols: GanttCol[]
  calendar: Calendar
  lines: GanttLine[]
  scale: GanttScale
  perDay: number
  unit: HoursUnit
  active: string | null
  chosen: Set<string>
  editMode: boolean
  onPress: (ev: React.MouseEvent, t: Task) => void
  onToggle: (id: string) => void
  // A bar dragged to these days (a bar of a task without periods is given as the task's id).
  onPeriod: (t: Task, barId: string, start: string, end: string) => void
}

// The Gantt chart: the same lines as the table (groups and tasks), the title at the left, and a bar for each task that has a start date.
// Only the lines in view are drawn once the list is long; the weekends and the lines of the weeks are one background, not a cell for each day.
export function TaskGantt({ cols, calendar, lines, scale, perDay, unit, active, chosen, editMode, onPress, onToggle, onPeriod }: Props) {
  const px = DAY_PX[scale]
  const head = scale === 'day' ? HEAD_DAYS : HEAD
  const today = todayDay()
  // A bar being dragged: where it was taken (the pointer), and how many days it is moved so far. Only in the day scale, where a day is wide enough to aim at.
  type Drag = { task: Task; id: string; mode: DragMode; x0: number; delta: number }
  const [drag, setDragState] = useState<Drag | null>(null)
  // The drag as it is now (kept here too: events come faster than the screen is drawn, and the end of the drag needs the last distance).
  const dragNow = useRef<Drag | null>(null)
  const setDrag = (d: Drag | null) => {
    dragNow.current = d
    setDragState(d)
  }
  // The click that ends a drag is not a click on the line.
  const dragged = useRef(false)
  const canDrag = scale === 'day'
  // The bars of each task: one for each planned period (from its start to its end), or one from the start for as long as the effort takes.
  const spans = useMemo(
    () =>
      new Map(
        lines.flatMap((l) => {
          const t = l.task
          if (!t) return []
          const periods = periodsOf(t)
          const spanList = periods.length
            ? periods.flatMap((p) => {
                const s = dayOf(p.start)
                const e = dayOf(p.end)
                return Number.isNaN(s) || Number.isNaN(e) ? [] : [{ id: p.id, span: { start: s, end: Math.max(s, e) } as Span }]
              })
            : (() => {
                const span = spanOf(t, perDay, calendar.isOff)
                return span ? [{ id: t.id, span }] : []
              })()
          return [[t.id, spanList.map((b) => ({ ...b, weight: Math.max(0.01, periods.length ? workDaysIn(b.span.start, b.span.end, calendar.isOff) : lengthOf(b.span)) }))] as const]
        }),
      ),
    [lines, perDay, calendar],
  )
  // The hours worked on each day, for each task (the entries of the same day added up).
  const actuals = useMemo(() => {
    const m = new Map<string, { day: number; hours: number }[]>()
    for (const l of lines) {
      if (!l.task) continue
      const byDay = new Map<number, number>()
      for (const w of worksOf(l.task)) {
        const d = dayOf(w.date)
        if (!Number.isNaN(d)) byDay.set(d, (byDay.get(d) ?? 0) + w.hours)
      }
      if (byDay.size)
        m.set(
          l.task.id,
          [...byDay].map(([day, hours]) => ({ day, hours })),
        )
    }
    return m
  }, [lines])
  const range: Span = useMemo(
    () => rangeOf([...[...spans.values()].flat().map((b) => b.span), ...[...actuals.values()].flat().map((a) => ({ start: a.day, end: a.day }))], today),
    [spans, actuals, today],
  )
  const days = range.end - range.start + 1
  // The part at the left is as wide as its columns (and the checkbox in the edit mode).
  const LEFT = (editMode ? SEL_W : 0) + cols.reduce((n, c) => n + c.width, 0)
  const width = LEFT + days * px
  const wrap = useRef<HTMLDivElement>(null)
  const [view, setView] = useState({ top: 0, height: 600 })
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const read = () => setView((v) => (v.top === el.scrollTop && v.height === el.clientHeight ? v : { top: el.scrollTop, height: el.clientHeight }))
    read()
    el.addEventListener('scroll', read, { passive: true })
    window.addEventListener('resize', read)
    return () => {
      el.removeEventListener('scroll', read)
      window.removeEventListener('resize', read)
    }
  }, [])
  // Open on today (and again when the scale changes).
  useEffect(() => {
    const el = wrap.current
    if (el) el.scrollLeft = Math.max(0, (today - range.start) * px - 80)
  }, [scale]) // eslint-disable-line react-hooks/exhaustive-deps
  const windowed = lines.length > WINDOW_FROM
  const from = windowed ? Math.max(0, Math.floor(view.top / ROW) - OVERSCAN) : 0
  const to = windowed ? Math.min(lines.length, Math.ceil((view.top + view.height) / ROW) + OVERSCAN) : lines.length

  // The marks of the header: a month label at the first of each month (and at the start), a day label for each day, or each Monday, or none.
  const marks = useMemo(() => {
    const months: { day: number; label: string }[] = []
    const dayMarks: number[] = []
    for (let d = range.start; d <= range.end; d++) {
      // The label of the first days is left out when a month begins within the width of a label (about 70px), so that the two do not overlap.
      const crowded = d === range.start && Array.from({ length: Math.ceil(70 / px) }, (_, i) => range.start + i + 1).some(monthStart)
      if ((d === range.start && !crowded) || monthStart(d)) months.push({ day: d, label: monthLabel(d) })
      if (scale === 'day' || (scale === 'week' && weekdayOf(d) === 1)) dayMarks.push(d)
    }
    return { months, dayMarks }
  }, [range, scale])
  const x = (day: number) => LEFT + (day - range.start) * px
  // The days off in the chart (Saturdays and Sundays, public holidays, the days set), one rectangle each.
  const offDays = useMemo(() => {
    const out: { day: number; hol: boolean; name: string }[] = []
    for (let d = range.start; d <= range.end; d++) {
      const i = calendar.info(d)
      if (i.off) out.push({ day: d, hol: i.kind !== 'weekend', name: i.name })
    }
    return out
  }, [range, calendar])

  return (
    <div className="tl-gantt" ref={wrap} role="group" aria-label={tr('ガントチャート')}>
      <div className="tg-inner" style={{ width, height: head + lines.length * ROW }}>
        <div className="tg-head" style={{ width, height: head }}>
          <div className="tg-corner" style={{ width: LEFT }}>
            {editMode && <span className="tg-cell" style={{ width: SEL_W }} />}
            {cols.map((c) => (
              <span key={c.id} className="tg-cell" style={{ width: c.width }} title={c.label}>
                {c.label}
              </span>
            ))}
          </div>
          {marks.months.map((m) => (
            <span key={m.day} className="tg-month" style={{ left: x(m.day) }}>
              {m.label}
            </span>
          ))}
          {marks.dayMarks.map((d) => (
            <span
              key={d}
              className={`tg-day${calendar.isOff(d) ? ' off' : ''}${calendar.info(d).kind === 'holiday' || calendar.info(d).kind === 'custom-off' ? ' hol' : ''}`}
              title={calendar.info(d).name || undefined}
              style={{ left: x(d), width: scale === 'day' ? px : px * 7, ...(scale === 'day' ? { top: 40 } : {}) }}
            >
              {dayNumber(d)}
            </span>
          ))}
          {scale === 'day' &&
            marks.dayMarks.map((d) => {
              const kind = calendar.info(d).kind
              // Sundays and holidays in red, Saturdays in blue (when they are not worked or holidays).
              const tone = kind === 'holiday' || kind === 'custom-off' || (kind === 'weekend' && weekdayOf(d) === 0) ? ' hol' : kind === 'weekend' ? ' sat' : ''
              return (
                <span key={`w${d}`} className={`tg-wd${tone}`} style={{ left: x(d), width: px }}>
                  {weekdayName(d)}
                </span>
              )
            })}
        </div>
        <div className="tg-grid" style={{ left: LEFT, top: head, width: days * px }}>
          {offDays.map((o) => (
            <span key={o.day} className={`tg-off${o.hol ? ' hol' : ''}`} style={{ left: (o.day - range.start) * px, width: px }} />
          ))}
          {today >= range.start && today <= range.end && <span className="tg-today" style={{ left: (today - range.start) * px + px / 2 }} title={tr('今日')} />}
        </div>
        {lines.slice(from, to).map((l, i) => {
          const top = head + (from + i) * ROW
          if (!l.task)
            return (
              <div key={`g:${l.name}`} className="tg-row tg-grp" style={{ top, height: ROW, width }}>
                <div className="tg-name tg-grpname" style={{ width: LEFT }}>
                  {l.name}
                  <span className="dim"> {l.count}</span>
                </div>
              </div>
            )
          const t = l.task
          const bars = spans.get(t.id) ?? []
          const totalWeight = bars.reduce((a, x) => a + x.weight, 0)
          const pct = doneOf(t)
          return (
            <div
              key={t.id}
              className={`tg-row${t.status === 'done' ? ' done' : ''}${active === t.id ? ' active' : ''}${chosen.has(t.id) ? ' chosen' : ''}`}
              style={{ top, height: ROW, width }}
              onClick={(ev) => (dragged.current ? (dragged.current = false) : onPress(ev, t))}
            >
              <div className="tg-name" style={{ width: LEFT }} title={t.title}>
                {editMode && (
                  <span className="tg-cell" style={{ width: SEL_W }}>
                    <input type="checkbox" checked={chosen.has(t.id)} onClick={(e) => e.stopPropagation()} onChange={() => onToggle(t.id)} aria-label={tr('選ぶ')} />
                  </span>
                )}
                {cols.map((c) => (
                  <span key={c.id} className={`tg-cell${c.id === 'title' ? ' tg-title' : ''}`} style={{ width: c.width }}>
                    {c.cell(t)}
                  </span>
                ))}
              </div>
              {bars.map((b, n) => {
                // The progress fills the bars in order: the bars before it take their share first.
                const before = bars.slice(0, n).reduce((a, x) => a + x.weight, 0)
                const fill = Math.min(1, Math.max(0, (pct / 100) * totalWeight - before) / b.weight)
                const moving = drag?.id === b.id && drag.task.id === t.id ? draggedSpan(b.span.start, b.span.end, drag.mode, drag.delta, calendar.isOff) : null
                const span = moving ? { ...b.span, ...moving } : b.span
                const begin = (e: React.PointerEvent, mode: DragMode) => {
                  if (!canDrag || e.button !== 0) return
                  e.stopPropagation()
                  dragged.current = false
                  e.currentTarget.setPointerCapture(e.pointerId)
                  setDrag({ task: t, id: b.id, mode, x0: e.clientX, delta: 0 })
                }
                const move = (e: React.PointerEvent) => {
                  const cur = dragNow.current
                  if (cur && cur.id === b.id) setDrag({ ...cur, delta: Math.round((e.clientX - cur.x0) / px) })
                }
                const finish = (e: React.PointerEvent) => {
                  const cur = dragNow.current
                  if (!cur || cur.id !== b.id) return
                  // The distance at the moment of letting go.
                  const delta = Math.round((e.clientX - cur.x0) / px)
                  const d = draggedSpan(b.span.start, b.span.end, cur.mode, delta, calendar.isOff)
                  setDrag(null)
                  if (delta !== 0 || Math.abs(e.clientX - cur.x0) > 3) dragged.current = true
                  if (delta !== 0) onPeriod(t, b.id, dateOf(d.start), dateOf(d.end))
                }
                return (
                  <div
                    key={b.id}
                    className={`tg-bar ${t.status}${canDrag ? ' drag' : ''}${moving ? ' dragging' : ''}`}
                    style={{ left: x(span.start), width: Math.max(3, lengthOf(span) * px - 2) }}
                    onPointerDown={(e) => begin(e, 'move')}
                    onPointerMove={move}
                    onPointerUp={finish}
                    onPointerCancel={() => setDrag(null)}
                    title={`${t.title}${bars.length > 1 ? ` (${n + 1}/${bars.length})` : ''}\n${dateOf(span.start)} – ${dateOf(span.end)}${t.hours !== null ? `\n${tr('工数')}: ${formatHours(t.hours, unit, perDay)}` : ''}${actualOf(t) > 0 ? `\n${tr('実績')}: ${formatHours(actualOf(t), unit, perDay)}` : ''}\n${tr('進捗率')}: ${pct}%${canDrag ? `\n${tr('ドラッグで期間を動かせます(両端で長さを変えます)')}` : ''}`}
                  >
                    <span className="tg-fill" style={{ width: `${Math.round(fill * 100)}%` }} />
                    {canDrag && <span className="tg-grip l" onPointerDown={(e) => begin(e, 'start')} />}
                    {canDrag && <span className="tg-grip r" onPointerDown={(e) => begin(e, 'end')} />}
                  </div>
                )
              })}
              {actuals.get(t.id)?.map((a) => (
                <span
                  key={a.day}
                  className="tg-actual"
                  style={{ left: x(a.day), width: Math.max(2, Math.min(1, a.hours / perDay) * px - 2) }}
                  title={`${tr('実績')} ${dateOf(a.day)}: ${formatHours(a.hours, unit, perDay)}`}
                />
              ))}
              {bars.length === 0 && (
                <span className="tg-nodate dim" style={{ left: LEFT + 8 }}>
                  {tr('開始日が未設定')}
                </span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
