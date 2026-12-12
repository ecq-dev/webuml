import { useId } from 'react'
import { tr } from '../i18n'
import type { Project, Task, TaskWork } from '../types'
import { formatHours, hoursFromUnit, hoursPerDayOf, hoursToUnit, hoursUnitLabel, hoursUnitOf, MAX_WORKS } from './model'
import { assigneesOf } from './tasks'
import { actualOf, newWork, todayText, withWorks, worksOf } from './work'

// The panel to register and edit the actual effort of a task: a line for each day (and person) it was worked on; the total goes against the planned effort.
export function WorkPanel({ project, task, onChange }: { project: Project; task: Task; onChange: (t: Task) => void }) {
  const unit = hoursUnitOf(project)
  const perDay = hoursPerDayOf(project)
  const list = useId()
  const works = worksOf(task)
  const set = (next: TaskWork[]) => onChange(withWorks(task, next))
  const patch = (id: string, p: Partial<TaskWork>) => set(works.map((w) => (w.id === id ? { ...w, ...p } : w)))
  const actual = actualOf(task)
  const plan = task.hours
  const over = plan !== null && actual > plan
  return (
    <div className="work-panel" role="group" aria-label={tr('実績工数')}>
      <div className="work-sum">
        {tr('実績')}: <b>{formatHours(actual, unit, perDay)}</b>
        {plan !== null && (
          <span className={over ? 'work-over' : 'dim'}>
            {' '}
            / {tr('予定')} {formatHours(plan, unit, perDay)}（{actual - plan >= 0 ? '+' : '−'}
            {formatHours(Math.abs(actual - plan), unit, perDay)}）
          </span>
        )}
      </div>
      {works.length === 0 && <p className="dim work-empty">{tr('実績はまだありません')}</p>}
      {works.map((w) => (
        <div key={w.id} className="work-row">
          <input type="date" value={w.date} onChange={(e) => e.target.value && patch(w.id, { date: e.target.value })} aria-label={tr('日付')} />
          <input
            type="number"
            min={0}
            step={unit === 'h' ? 0.25 : unit === 'd' ? 0.125 : 0.1}
            inputMode="decimal"
            value={hoursToUnit(w.hours, unit, perDay)}
            onChange={(e) => patch(w.id, { hours: e.target.value === '' || !Number.isFinite(Number(e.target.value)) ? 0 : hoursFromUnit(Math.max(0, Number(e.target.value)), unit, perDay) })}
            aria-label={tr('実績工数({unit})', { unit: hoursUnitLabel(unit) })}
            title={hoursUnitLabel(unit)}
          />
          <input value={w.who} list={list} autoComplete="off" placeholder={task.assignee || tr('実施者')} onChange={(e) => patch(w.id, { who: e.target.value })} aria-label={tr('実施者')} />
          <input value={w.note} placeholder={tr('メモ')} onChange={(e) => patch(w.id, { note: e.target.value })} aria-label={tr('メモ')} />
          <button className="btn" onClick={() => set(works.filter((x) => x.id !== w.id))} aria-label={tr('この実績を削除')} title={tr('この実績を削除')}>
            ×
          </button>
        </div>
      ))}
      <datalist id={list}>
        {assigneesOf(project).map((a) => (
          <option key={a} value={a} />
        ))}
      </datalist>
      <div className="row work-actions">
        <button className="btn" disabled={works.length >= MAX_WORKS} onClick={() => set([...works, newWork({ date: todayText(), hours: unit === 'h' ? 1 : perDay, who: task.assignee })])}>
          {tr('実績を追加')}
        </button>
        <span className="dim">{hoursUnitLabel(unit)}</span>
      </div>
    </div>
  )
}
