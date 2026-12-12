import { useMemo, useState } from 'react'
import { tr } from '../../i18n'
import { formatHours } from '../../tasks/model'
import { DEFAULT_WORK_GROUPS, flattenWork, groupWork, workGroupKeys, workGroupLabel, workMonths } from '../../tasks/work'
import type { HoursUnit, Task, TaskField } from '../../types'

const MAX_LEVELS = 6

// The work view of the task list: the actual effort of the tasks on show, grouped in levels the person chooses and orders (the people, each task field, the task, the month, the day), for a month or for all of it.
export function WorkSummary({
  tasks,
  fields,
  groups,
  onGroups,
  unit,
  perDay,
  onOpen,
}: {
  tasks: Task[]
  fields: TaskField[]
  groups: string[]
  onGroups: (next: string[]) => void
  unit: HoursUnit
  perDay: number
  onOpen: (id: string) => void
}) {
  const [month, setMonth] = useState('')
  const months = useMemo(() => workMonths(tasks), [tasks])
  // A month that has no work any more is not applied.
  const period = months.includes(month) ? month : ''
  // A field that was removed is not a level any more.
  const all = useMemo(() => workGroupKeys(fields), [fields])
  const levels = useMemo(() => groups.filter((g) => all.includes(g)), [groups, all])
  const used = levels.length ? levels : DEFAULT_WORK_GROUPS
  const sum = useMemo(() => groupWork(tasks, used, period), [tasks, used, period])
  const lines = useMemo(() => flattenWork(sum.rows), [sum])
  const hours = (h: number) => formatHours(h, unit, perDay)
  const free = all.filter((k) => !used.includes(k))
  const move = (i: number, d: -1 | 1) => {
    const next = [...used]
    ;[next[i], next[i + d]] = [next[i + d], next[i]]
    onGroups(next)
  }
  return (
    <div className="tl-work">
      <div className="tl-bar">
        <span className="tl-ctl">{tr('集計の単位')}</span>
        <ol className="work-levels">
          {used.map((k, i) => (
            <li key={k} className="work-level">
              <span className="work-level-n">{i + 1}</span>
              <span>{workGroupLabel(k, fields)}</span>
              <button className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} title={tr('前へ')} aria-label={tr('前へ')}>
                ◀
              </button>
              <button className="icon-btn" disabled={i === used.length - 1} onClick={() => move(i, 1)} title={tr('後ろへ')} aria-label={tr('後ろへ')}>
                ▶
              </button>
              <button className="icon-btn" disabled={used.length === 1} onClick={() => onGroups(used.filter((x) => x !== k))} title={tr('外す')} aria-label={tr('外す')}>
                ×
              </button>
            </li>
          ))}
        </ol>
        {free.length > 0 && used.length < MAX_LEVELS && (
          <select
            className="work-add"
            value=""
            aria-label={tr('集計の単位を足す')}
            onChange={(e) => {
              if (e.target.value) onGroups([...used, e.target.value])
            }}
          >
            <option value="">{tr('+ 単位を足す')}</option>
            {free.map((k) => (
              <option key={k} value={k}>
                {workGroupLabel(k, fields)}
              </option>
            ))}
          </select>
        )}
        <label className="tl-ctl">
          {tr('期間')}
          <select value={period} onChange={(e) => setMonth(e.target.value)}>
            <option value="">{tr('すべて')}</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <span className="dim">
          {tr('実績合計')}: <b>{hours(sum.total)}</b>
          {sum.plan > 0 && ` / ${tr('予定')} ${hours(sum.plan)}`}
        </span>
      </div>
      {lines.length === 0 ? (
        <div className="empty-hint">{tr('作業実績はまだありません。タスクの編集パネルの「実績工数」から登録します')}</div>
      ) : (
        <div className="tl-tablewrap">
          <table className="tl-table">
            <thead>
              <tr>
                <th>{used.map((k) => workGroupLabel(k, fields)).join(' › ')}</th>
                <th className="num">{tr('実績')}</th>
                <th className="num">{tr('予定')}</th>
                <th className="num">{tr('差')}</th>
                <th className="num">{tr('件数')}</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((r) => {
                const diff = r.actual - r.plan
                const leaf = r.level === used.length - 1
                return (
                  <tr key={r.id} className={`${r.taskId ? 'tl-row' : ''}${leaf ? '' : ' work-group'}`} onClick={r.taskId ? () => onOpen(r.taskId!) : undefined}>
                    <td className="c-title" style={{ paddingLeft: 8 + r.level * 18 }}>
                      {r.label || tr('(未設定)')}
                    </td>
                    <td className="num">{hours(r.actual)}</td>
                    <td className="num">{r.plan ? hours(r.plan) : ''}</td>
                    <td className={`num${diff > 0 && r.plan ? ' work-over' : ''}`}>{r.plan ? `${diff >= 0 ? '+' : '−'}${hours(Math.abs(diff))}` : ''}</td>
                    <td className="num">{r.count}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
