import { useId, useState } from 'react'
import { tr } from '../i18n'
import { modelOf } from '../diagrams/models'
import type { Project, Task, TaskPriority, TaskStatus } from '../types'
import { formatHours, hoursFromUnit, hoursPerDayOf, hoursToUnit, hoursUnitLabel, hoursUnitOf, PRIORITIES, priorityLabel, STATUSES, statusLabel } from './model'
import { assigneesOf } from './tasks'
import { PeriodsPanel } from './PeriodsPanel'
import { WorkPanel } from './WorkPanel'
import { actualOf, worksOf } from './work'

// Where the task was registered from, in a line ("画面遷移図 › ログイン画面 (画面)").
export function originText(project: Project, t: Task): string {
  const o = t.origin
  if (!o) return ''
  const d = project.diagrams.find((x) => x.id === o.diagramId)
  const kind = modelOf(o.diagramType)?.label ?? ''
  const name = d?.name ?? o.diagramName
  const gone = d ? '' : ` ${tr('(削除済み)')}`
  return [kind && `${kind}`, `${name}${gone}`, o.objectName && `${o.objectName}${o.objectKind ? ` (${o.objectKind})` : ''}`].filter(Boolean).join(' › ')
}

// The fields of a task: what is needed (the title) and what may be left empty (priority, who, planned start, planned effort).
export function TaskForm({ project, task, onChange, autoFocus }: { project: Project; task: Task; onChange: (t: Task) => void; autoFocus?: boolean }) {
  const set = (patch: Partial<Task>) => onChange({ ...task, ...patch })
  const list = useId()
  const unit = hoursUnitOf(project)
  const perDay = hoursPerDayOf(project)
  const [workOpen, setWorkOpen] = useState(false)
  const actual = actualOf(task)
  return (
    <div className="task-form">
      {task.origin && (
        <div className="dim task-origin" title={tr('作成元')}>
          {tr('作成元')}: {originText(project, task)}
        </div>
      )}
      <label className="f">
        {tr('件名')}
        <input value={task.title} autoFocus={autoFocus} placeholder={tr('例: ログイン画面のレイアウトを作る')} onChange={(e) => set({ title: e.target.value })} />
      </label>
      <label className="f">
        {tr('説明(任意)')}
        <textarea rows={3} value={task.note} onChange={(e) => set({ note: e.target.value })} />
      </label>
      <div className="row task-row">
        <label className="f">
          {tr('状態')}
          <select value={task.status} onChange={(e) => set({ status: e.target.value as TaskStatus })}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {statusLabel(s)}
              </option>
            ))}
          </select>
        </label>
        <label className="f">
          {tr('優先度(任意)')}
          <select value={task.priority} onChange={(e) => set({ priority: e.target.value as TaskPriority | '' })}>
            <option value="">{priorityLabel('')}</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {priorityLabel(p)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {(project.taskFields ?? []).length > 0 && (
        <div className="row task-row task-fields">
          {(project.taskFields ?? []).map((f) => {
            const v = task.fields?.[f.id] ?? ''
            return (
              <label key={f.id} className="f">
                {f.name}
                <select value={v} onChange={(e) => set({ fields: withValue(task.fields, f.id, e.target.value) })}>
                  <option value="">{tr('指定なし')}</option>
                  {/* A value that is no longer among the options (renamed by someone else) stays chosen until changed. */}
                  {v && !f.options.includes(v) && <option value={v}>{v}</option>}
                  {f.options.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </select>
              </label>
            )
          })}
        </div>
      )}
      <label className="f">
        {tr('担当者(任意)')}
        <input value={task.assignee} list={list} autoComplete="off" onChange={(e) => set({ assignee: e.target.value })} />
        <datalist id={list}>
          {assigneesOf(project).map((a) => (
            <option key={a} value={a} />
          ))}
        </datalist>
      </label>
      <label className="f">
        {tr('予定工数({unit}・任意)', { unit: hoursUnitLabel(unit) })}
        <input
          type="number"
          min={0}
          step={unit === 'h' ? 0.25 : unit === 'd' ? 0.125 : 0.1}
          inputMode="decimal"
          value={task.hours === null || task.hours === undefined ? '' : hoursToUnit(task.hours, unit, perDay)}
          onChange={(e) => set({ hours: e.target.value === '' || !Number.isFinite(Number(e.target.value)) ? null : hoursFromUnit(Math.max(0, Number(e.target.value)), unit, perDay) })}
        />
      </label>
      <div className="f">
        {tr('予定期間(任意。複数可)')}
        <PeriodsPanel project={project} task={task} onChange={onChange} />
      </div>
      <label className="f task-progress">
        <span>
          {tr('進捗率')} <b>{task.progress ?? 0}%</b>
        </span>
        {/* Slid along a bar in steps of 5; the arrow keys move it by a step too. */}
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={task.progress ?? 0}
          onChange={(e) => set({ progress: Number(e.target.value) })}
          aria-label={tr('進捗率')}
          aria-valuetext={`${task.progress ?? 0}%`}
        />
        <span className="task-progress-scale dim" aria-hidden="true">
          <span>0</span>
          <span>50</span>
          <span>100%</span>
        </span>
      </label>
      <button type="button" className={`btn work-toggle${workOpen ? ' on' : ''}`} aria-expanded={workOpen} onClick={() => setWorkOpen(!workOpen)} title={tr('実績工数を登録・編集します')}>
        {tr('実績工数')}
        {worksOf(task).length > 0 && ` (${formatHours(actual, unit, perDay)})`}
      </button>
      {workOpen && <WorkPanel project={project} task={task} onChange={onChange} />}
    </div>
  )
}

// The values of a task with one field set (an empty value clears it).
function withValue(fields: Task['fields'] | undefined, id: string, v: string): Task['fields'] {
  const next = { ...(fields ?? {}) }
  if (v) next[id] = v
  else delete next[id]
  return next
}
