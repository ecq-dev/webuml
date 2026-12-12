import { useEffect, useState } from 'react'
import { ToolIcon } from '../Tools'
import type { Commit } from '../diagrams/types'
import { tr } from '../i18n'
import type { HoursUnit, Project, TasklistDiagram } from '../types'
import { ColumnsPanel } from './ColumnsButton'
import { FieldsPanel } from './FieldSettings'
import { HolidaysPanel } from './HolidaySettings'
import { DAYS_PER_MONTH, DEFAULT_HOURS_PER_DAY, HOURS_UNITS, hoursPerDayOf, hoursUnitLabel } from './model'

// The settings of the task list (the gear in the header): the unit the effort is shown in, and buttons that open the panels for the task fields and for the columns of the table.
type Panel = 'menu' | 'fields' | 'columns' | 'holidays'

export function TaskSettingsButton({ project, diagram, commit }: { project: Project; diagram: TasklistDiagram; commit: Commit }) {
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  const [panel, setPanel] = useState<Panel | null>(null)
  const close = () => setPanel(null)
  useEffect(() => {
    if (panel !== 'menu') return
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setPanel(null)
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [panel])
  const unit = diagram.hoursUnit ?? 'h'
  const setUnit = (u: HoursUnit) =>
    commit((p) => ({ ...p, diagrams: p.diagrams.map((d) => (d.id === diagram.id && d.type === 'tasklist' ? { ...d, hoursUnit: u === 'h' ? undefined : u } : d)) }), 'tl-unit')
  const perDay = hoursPerDayOf(project)
  // What is typed in the box while it is typed (it may be empty on the way to another number).
  const [draft, setDraft] = useState<string | null>(null)
  // The hours of a person-day; an out of range or empty box leaves it as it was.
  const setPerDay = (v: string) => {
    const n = Number(v)
    if (v === '' || !Number.isFinite(n) || n < 1 || n > 24) return
    commit(
      (p) => ({
        ...p,
        diagrams: p.diagrams.map((d) => (d.id === diagram.id && d.type === 'tasklist' ? { ...d, hoursPerDay: n === DEFAULT_HOURS_PER_DAY ? undefined : Math.round(n * 100) / 100 } : d)),
      }),
      'tl-perday',
    )
  }
  const width = Math.min(300, window.innerWidth - 16)
  const left = at ? Math.max(8, Math.min(at.x - 24, window.innerWidth - width - 8)) : 0

  return (
    <>
      <button
        className="tab-add icon kind-tool"
        aria-label={tr('タスクの設定')}
        aria-expanded={panel ? true : undefined}
        title={tr('タスクの設定')}
        onClick={(e) => {
          if (panel) return setPanel(null)
          const r = e.currentTarget.getBoundingClientRect()
          setAt({ x: r.left + r.width / 2, y: r.bottom })
          setPanel('menu')
        }}
      >
        <ToolIcon path="M12 9a3 3 0 100 6 3 3 0 000-6z M19.4 13a7.7 7.7 0 000-2l2-1.5-2-3.4-2.3.9a7.6 7.6 0 00-1.7-1L15 3.5h-4l-.4 2.5a7.6 7.6 0 00-1.7 1l-2.3-.9-2 3.4 2 1.5a7.7 7.7 0 000 2l-2 1.5 2 3.4 2.3-.9c.5.4 1.1.7 1.7 1l.4 2.5h4l.4-2.5c.6-.3 1.2-.6 1.7-1l2.3.9 2-3.4z" />
      </button>
      {at && panel === 'menu' && (
        <>
          <div className="menu-scrim" onPointerDown={close} />
          <div className="task-bubble task-settings" role="dialog" aria-label={tr('タスクの設定')} style={{ left, top: at.y + 10, width }}>
            <b>{tr('タスクの設定')}</b>
            <label className="f">
              {tr('工数の表示単位')}
              <select value={unit} onChange={(e) => setUnit(e.target.value as HoursUnit)}>
                {HOURS_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {hoursUnitLabel(u)}
                    {u === 'm' ? tr('(1人月 = {n}人日)', { n: DAYS_PER_MONTH }) : ''}
                  </option>
                ))}
              </select>
            </label>
            <label className="f">
              {tr('1人日の時間数')}
              <span className="row">
                <input type="number" min={1} max={24} step={0.5} value={draft ?? perDay} onChange={(e) => (setDraft(e.target.value), setPerDay(e.target.value))} onBlur={() => setDraft(null)} />
                {tr('時間')}
              </span>
            </label>
            <button className="btn" onClick={() => setPanel('fields')}>
              {tr('タスク区分の管理…')}
            </button>
            <button className="btn" onClick={() => setPanel('holidays')}>
              {tr('休日の設定…')}
            </button>
            <button className="btn" onClick={() => setPanel('columns')}>
              {tr('明細の表示列…')}
            </button>
          </div>
        </>
      )}
      {at && panel === 'fields' && <FieldsPanel project={project} commit={commit} x={at.x} y={at.y} onClose={close} />}
      {at && panel === 'holidays' && <HolidaysPanel diagram={diagram} commit={commit} x={at.x} y={at.y} onClose={close} />}
      {at && panel === 'columns' && <ColumnsPanel project={project} diagram={diagram} commit={commit} x={at.x} y={at.y} onClose={close} />}
    </>
  )
}
