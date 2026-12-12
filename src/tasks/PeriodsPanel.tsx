import { tr } from '../i18n'
import type { Project, Task, TaskPeriod } from '../types'
import { calendarOf } from './holidays'
import { hoursPerDayOf } from './model'
import { firstPeriod, MAX_PERIODS, nextPeriod, periodsOf, withPeriods } from './periods'
import { todayText } from './work'

// The panel for the planned periods of a task: a line for each period with its start and its end. A task can have several (planned in stretches); the effort stays one figure.
export function PeriodsPanel({ project, task, onChange }: { project: Project; task: Task; onChange: (t: Task) => void }) {
  const periods = periodsOf(task)
  const set = (next: TaskPeriod[]) => onChange(withPeriods(task, next))
  // A start and an end are always both there: a date cannot be emptied, and an end is never before its start.
  const patch = (id: string, p: Partial<TaskPeriod>) =>
    set(
      periods.map((x) => {
        if (x.id !== id) return x
        const next = { ...x, ...p }
        if (p.start && next.end < next.start) next.end = next.start
        if (p.end && next.end < next.start) next.start = next.end
        return next
      }),
    )
  if (!periods.length) {
    const d = project.diagrams.find((x) => x.type === 'tasklist')
    return (
      <div className="work-panel">
        <p className="dim work-empty">
          {task.start && `${tr('開始')}: ${task.start} `}
          {tr('予定期間は、開始と終了を決めます。複数の期間を設定すると、1つのタスクを離れた期間に分けて予定できます。')}
        </p>
        <div className="row work-actions">
          <button
            type="button"
            className="btn"
            onClick={() => onChange(withPeriods(task, [firstPeriod(task, todayText(), hoursPerDayOf(project), calendarOf(d?.type === 'tasklist' ? d : undefined).isOff)]))}
          >
            {tr('予定期間を設定する')}
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="work-panel" role="group" aria-label={tr('予定期間')}>
      {periods.map((p, i) => (
        <div key={p.id} className="periods-row">
          <span className="dim">{i + 1}</span>
          <input type="date" value={p.start} onChange={(e) => e.target.value && patch(p.id, { start: e.target.value })} aria-label={tr('開始')} />
          <span className="dim">–</span>
          <input type="date" value={p.end} onChange={(e) => e.target.value && patch(p.id, { end: e.target.value })} aria-label={tr('終了')} />
          <button type="button" className="btn" onClick={() => set(periods.filter((x) => x.id !== p.id))} aria-label={tr('この期間を削除')} title={tr('この期間を削除')}>
            ×
          </button>
        </div>
      ))}
      <div className="row work-actions">
        <button type="button" className="btn" disabled={periods.length >= MAX_PERIODS} onClick={() => set([...periods, nextPeriod(periods, todayText())])}>
          {tr('期間を追加')}
        </button>
      </div>
    </div>
  )
}
