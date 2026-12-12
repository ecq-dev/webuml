import { useId, useState } from 'react'
import { tr } from '../i18n'
import type { Project, TaskPriority, TaskStatus } from '../types'
import { hoursFromUnit, hoursPerDayOf, hoursUnitLabel, hoursUnitOf, PRIORITIES, priorityLabel, STATUSES, statusLabel } from './model'
import { assigneesOf, type BulkPatch } from './tasks'

// The bubble that edits the chosen tasks at once. Each item has a check box: only the items that are checked are written to the tasks (the title and the description are
// not here, they are each task's own).
export function BulkEdit({ project, count, x, y, onApply, onClose }: { project: Project; count: number; x: number; y: number; onApply: (patch: BulkPatch) => void; onClose: () => void }) {
  const list = useId()
  const fields = project.taskFields ?? []
  const unit = hoursUnitOf(project)
  const perDay = hoursPerDayOf(project)
  const [on, setOn] = useState<Record<string, boolean>>({})
  const [status, setStatus] = useState<TaskStatus>('todo')
  const [priority, setPriority] = useState<TaskPriority | ''>('')
  const [assignee, setAssignee] = useState('')
  const [start, setStart] = useState('')
  const [hours, setHours] = useState('')
  const [progress, setProgress] = useState(0)
  const [values, setValues] = useState<Record<string, string>>({})
  const width = Math.min(420, window.innerWidth - 16)
  const left = Math.max(8, Math.min(x, window.innerWidth - width - 8))

  const row = (id: string, label: string, control: React.ReactNode) => (
    <div className="bulk-row" key={id}>
      <label className="bulk-on">
        <input type="checkbox" checked={!!on[id]} onChange={(e) => setOn({ ...on, [id]: e.target.checked })} aria-label={tr('{name}を変更する', { name: label })} />
        {label}
      </label>
      <div className="bulk-ctl" aria-disabled={!on[id]}>
        {control}
      </div>
    </div>
  )
  // What is written: only the checked items; an empty value clears the item.
  const patch = (): BulkPatch => {
    const p: BulkPatch = {}
    if (on.status) p.status = status
    if (on.priority) p.priority = priority
    if (on.assignee) p.assignee = assignee.trim()
    if (on.start) p.start = start
    if (on.hours) p.hours = hours === '' || !Number.isFinite(Number(hours)) ? null : hoursFromUnit(Math.max(0, Number(hours)), unit, perDay)
    if (on.progress) p.progress = progress
    const f = fields.filter((x) => on[`field:${x.id}`]).map((x) => [x.id, values[x.id] ?? ''] as const)
    if (f.length) p.fields = Object.fromEntries(f)
    return p
  }
  const any = Object.values(on).some(Boolean)
  const dis = (id: string) => !on[id]

  return (
    <>
      <div className="menu-scrim" onPointerDown={onClose} />
      <div className="task-bubble task-bulk" role="dialog" aria-label={tr('まとめて編集')} style={{ left, top: y, width, maxHeight: `calc(100vh - ${y + 16}px)` }}>
        <b>{tr('{n}件をまとめて編集', { n: count })}</b>
        <p className="dim task-settings-note">{tr('変えたい項目にチェックを入れて、値を決めます。件名と説明は、タスクごとのものなので、ここでは変えられません。')}</p>
        {row(
          'status',
          tr('状態'),
          <select value={status} disabled={dis('status')} onChange={(e) => setStatus(e.target.value as TaskStatus)}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {statusLabel(s)}
              </option>
            ))}
          </select>,
        )}
        {row(
          'priority',
          tr('優先度'),
          <select value={priority} disabled={dis('priority')} onChange={(e) => setPriority(e.target.value as TaskPriority | '')}>
            <option value="">{tr('指定なし')}</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {priorityLabel(p)}
              </option>
            ))}
          </select>,
        )}
        {fields.map((f) =>
          row(
            `field:${f.id}`,
            f.name,
            <select value={values[f.id] ?? ''} disabled={dis(`field:${f.id}`)} onChange={(e) => setValues({ ...values, [f.id]: e.target.value })}>
              <option value="">{tr('指定なし')}</option>
              {f.options.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>,
          ),
        )}
        {row(
          'assignee',
          tr('担当者'),
          <>
            <input value={assignee} list={list} disabled={dis('assignee')} placeholder={tr('空にすると担当者なし')} onChange={(e) => setAssignee(e.target.value)} />
            <datalist id={list}>
              {assigneesOf(project).map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </>,
        )}
        {row('start', tr('予定開始日'), <input type="date" value={start} disabled={dis('start')} onChange={(e) => setStart(e.target.value)} />)}
        {row(
          'hours',
          tr('予定工数({unit})', { unit: hoursUnitLabel(unit) }),
          <input type="number" min={0} step={0.25} inputMode="decimal" value={hours} disabled={dis('hours')} placeholder={tr('空にすると未入力')} onChange={(e) => setHours(e.target.value)} />,
        )}
        {row(
          'progress',
          tr('進捗率'),
          <span className="bulk-progress">
            <input type="range" min={0} max={100} step={5} value={progress} disabled={dis('progress')} onChange={(e) => setProgress(Number(e.target.value))} aria-label={tr('進捗率')} />
            <b>{progress}%</b>
          </span>,
        )}
        <div className="row bulk-actions">
          <button className="btn" onClick={onClose}>
            {tr('閉じる')}
          </button>
          <button className="btn primary" disabled={!any} onClick={() => onApply(patch())}>
            {tr('{n}件に反映', { n: count })}
          </button>
        </div>
      </div>
    </>
  )
}
