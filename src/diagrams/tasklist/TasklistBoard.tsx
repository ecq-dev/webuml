import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useDocs } from '../../docs/DocContext'
import { tr } from '../../i18n'
import { Confirm } from '../../ui'
import { NOT_SET } from '../../tasks/tasks'
import { columnsOf, formatHours, hoursPerDayOf, SORT_KEYS, sortKeyLabel, FIELD_GROUP, defaultFields, groupLabel, groupsOf, newTask, priorityLabel, statusLabel } from '../../tasks/model'
import { TaskGantt, type GanttCol } from './TaskGantt'
import { AddButton } from '../../board/ItemPicker'
import { calendarOf } from '../../tasks/holidays'
import { withPeriodSet } from '../../tasks/periods'
import { WorkSummary } from './WorkSummary'
import { BulkEdit } from '../../tasks/BulkEdit'
import { type BulkPatch, doneOf, groupTasks, matchFields, taskStats, matchTask, tasksOf, withoutTask, withoutTasks, withTask, withTasksPatched } from '../../tasks/tasks'
import { originText, TaskForm } from '../../tasks/TaskForm'
import { onTaskAddRequest, setTaskEditMode, type TaskView, useStoredView, useTaskEditMode } from '../../tasks/ui'
import type { Task, TaskGroupBy, TasklistDiagram } from '../../types'
import type { BoardProps } from '../types'

const DOUBLE_MS = 450
// Only the lines in view (and a few around) are drawn once the list is long: every line is this high (see .tl-table in the CSS), so the rest is made up with a blank.
const ROW_H = 38
const WINDOW_FROM = 120
const OVERSCAN = 12
interface Line {
  name: string
  count: number
  task?: Task
}

// The task list: every task of the project as a table (one task a line), classified by where it was made (or by a field), searched by text.
// A double click (or double tap) on a line opens a bubble to edit it; the edit mode chooses several lines to delete together.
export function TasklistBoard({ project, diagram, commit, openDiagram }: BoardProps<TasklistDiagram>) {
  const tasks = tasksOf(project)
  // The Markdown (F3) of a task is kept in this diagram's docs under the task's id; choosing a line chooses it for the pane.
  const { select, show } = useDocs()
  const docOf = (id: string) => diagram.docs?.[id] ?? ''
  // What is searched and picked is kept on this device and comes back when the list is opened again.
  const [stored, setStored] = useStoredView(`webuml-tasklist-view:${project.id}:${diagram.id}`)
  const fields = project.taskFields ?? []
  const unit = diagram.hoursUnit ?? 'h'
  const perDay = hoursPerDayOf(project)
  const q = stored.q
  const setQ = (v: string) => setStored({ q: v })
  // A pick of a field that is gone, or of a value that is gone, is not applied (nor shown).
  const pick = useMemo(
    () => Object.fromEntries(Object.entries(stored.pick).filter(([id, v]) => fields.find((f) => f.id === id)?.options.includes(v) || (v === NOT_SET && fields.some((f) => f.id === id)))),
    [stored.pick, fields],
  )
  const setPick = (p: Record<string, string>) => setStored({ pick: p })
  // The search is worked out a little behind the typing, so that the typing is not held up by a long list.
  const dq = useDeferredValue(q)
  // The search by the values of the task fields: the value wanted for each field (a field without an entry takes any); NOT_SET is the tasks that have none.
  // The edit mode is switched by the icon of the header; the board is where it shows.
  const editMode = useTaskEditMode()
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [active, setActive] = useState<string | null>(null)
  const [bubble, setBubble] = useState<{ id: string; x: number; y: number } | null>(null)
  const last = useRef<{ id: string; at: number } | null>(null)

  const shown = useMemo(
    () => tasks.filter((t) => (!diagram.hideDone || t.status !== 'done') && matchTask(t, dq, docOf(t.id)) && matchFields(t, pick) && (!stored.ai || (stored.ai === 'only') === (t.ai === true))),
    [tasks, diagram.hideDone, diagram.docs, dq, pick, stored.ai],
  )
  // The columns that are shown (the title always).
  const hiddenCols = new Set(diagram.hiddenColumns ?? [])
  const col = (id: string) => !hiddenCols.has(id)
  const shownFields = fields.filter((f) => col(`${FIELD_GROUP}${f.id}`))
  // The columns at the left of the Gantt chart are the ones chosen for the table (the title is always there).
  const ganttCols: GanttCol[] = columnsOf(fields)
    .filter((c) => c.fixed || col(c.id))
    .map((c): GanttCol => {
      const base = { id: c.id, label: c.label }
      if (c.id === 'status') return { ...base, width: 70, cell: (t) => <span className={`tl-st ${t.status}`}>{statusLabel(t.status)}</span> }
      if (c.id === 'title') return { ...base, width: 210, cell: (t) => t.title || tr('(件名なし)') }
      if (c.id === 'prio') return { ...base, width: 64, cell: (t) => (t.priority ? priorityLabel(t.priority) : '') }
      if (c.id === 'who') return { ...base, width: 92, cell: (t) => t.assignee }
      if (c.id === 'start') return { ...base, width: 100, cell: (t) => t.start }
      if (c.id === 'hours') return { ...base, width: 84, cell: (t) => (t.hours !== null ? formatHours(t.hours, unit, perDay) : '') }
      if (c.id === 'progress') return { ...base, width: 64, cell: (t) => `${doneOf(t)}%` }
      if (c.id === 'from') return { ...base, width: 180, cell: (t) => (t.origin ? originText(project, t) : '') }
      const fieldId = c.id.slice(FIELD_GROUP.length)
      return { ...base, width: 92, cell: (t) => t.fields?.[fieldId] ?? '' }
    })
  const colCount = (editMode ? 1 : 0) + 1 + ['status', 'prio', 'who', 'start', 'hours', 'progress', 'from'].filter(col).length + shownFields.length
  // A grouping by a field that is gone falls back to the automatic one.
  const groupBy = groupsOf(project).includes(diagram.groupBy) ? diagram.groupBy : 'auto'
  // A sort by a field that is gone is the usual order.
  const sortBy = diagram.sortBy && (SORT_KEYS.includes(diagram.sortBy) || fields.some((f) => `${FIELD_GROUP}${f.id}` === diagram.sortBy)) ? diagram.sortBy : undefined
  const groups = useMemo(() => groupTasks(shown, groupBy, fields, { by: sortBy, desc: diagram.sortDesc }), [shown, groupBy, fields, sortBy, diagram.sortDesc])
  // The groups and their tasks as one list of lines (a group's heading, then its tasks), of which only a window is drawn.
  const lines = useMemo(
    () => groups.flatMap((g): Line[] => [...(g.name ? [{ name: g.name, count: g.tasks.length }] : []), ...g.tasks.map((t) => ({ name: g.name, count: g.tasks.length, task: t }))]),
    [groups],
  )
  // The table scrolls inside its own box (its heading stays on top); its scrolling and the height of a line (measured, so a font or zoom that changes it is followed) set the window.
  const wrap = useRef<HTMLDivElement>(null)
  const [view, setView_] = useState({ top: 0, height: 800, row: ROW_H, head: 32 })
  const gantt = diagram.viewMode === 'gantt'
  const work = diagram.viewMode === 'work'
  const calendar = useMemo(() => calendarOf(diagram), [diagram.holidayCountry, diagram.calendar]) // eslint-disable-line react-hooks/exhaustive-deps
  const hasTable = shown.length > 0 && !gantt && !work
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const read = () => {
      const row = el.querySelector<HTMLElement>('tr.tl-row')?.getBoundingClientRect().height || ROW_H
      const head = el.querySelector<HTMLElement>('thead')?.getBoundingClientRect().height || 32
      setView_((v) => (v.top === el.scrollTop && v.height === el.clientHeight && v.row === row && v.head === head ? v : { top: el.scrollTop, height: el.clientHeight, row, head }))
    }
    read()
    el.addEventListener('scroll', read, { passive: true })
    window.addEventListener('resize', read)
    return () => {
      el.removeEventListener('scroll', read)
      window.removeEventListener('resize', read)
    }
  }, [hasTable, lines.length])
  const windowed = lines.length > WINDOW_FROM
  const rowH = view.row
  const first = Math.max(0, Math.floor((view.top - view.head) / rowH) - OVERSCAN)
  const start = windowed ? Math.min(first, Math.max(0, lines.length - 1)) : 0
  const end = windowed ? Math.min(lines.length, Math.ceil((view.top + view.height) / rowH) + OVERSCAN) : lines.length
  // The figures are of what is shown (the search and the picks narrow them); the number that matches is told first when something narrows the list.
  const stats = useMemo(() => {
    const all = taskStats(shown, fields, unit, perDay)
    return shown.length === tasks.length ? all : [{ label: tr('表示中'), value: tr('{n}件 / 全{m}件', { n: shown.length, m: tasks.length }) }, ...all]
  }, [shown, tasks.length, fields, unit, perDay])

  // What is chosen cannot outlive the task, nor the mode.
  useEffect(() => {
    setChosen((c) => {
      const alive = new Set(tasks.map((t) => t.id))
      const next = new Set([...c].filter((id) => alive.has(id)))
      return next.size === c.size ? c : next
    })
  }, [tasks])
  useEffect(() => {
    if (!editMode) {
      setChosen(new Set())
      setBulk(null)
    }
  }, [editMode])

  const setView = (patch: Partial<TasklistDiagram>) => commit((p) => ({ ...p, diagrams: p.diagrams.map((d) => (d.id === diagram.id ? ({ ...d, ...patch } as TasklistDiagram) : d)) }), 'tl-view')
  const edit = (t: Task) => commit((p) => withTask(p, t), `task:${t.id}`)
  const add = () => {
    const t = newTask({ title: tr('新しいタスク'), fields: defaultFields(project) })
    commit((p) => withTask(p, t))
    setStored({ q: '', pick: {}, ai: '' })
    setBubble({ id: t.id, x: Math.round(window.innerWidth / 2 - 200), y: 120 })
  }
  // The header icon asks for a task through this (kept current, so the request uses the latest project).
  const addRef = useRef(add)
  addRef.current = add
  useEffect(() => onTaskAddRequest(() => addRef.current()), [])
  // Leaving the list ends the edit mode.
  useEffect(() => () => setTaskEditMode(false), [])
  const toggle = (id: string) =>
    setChosen((c) => {
      const next = new Set(c)
      if (!next.delete(id)) next.add(id)
      return next
    })
  const shownIds = shown.map((t) => t.id)
  const allChosen = shownIds.length > 0 && shownIds.every((id) => chosen.has(id))
  // The bulk edit bubble (opened from the bar of the edit mode), and what it writes to the chosen tasks.
  const [bulk, setBulk] = useState<{ x: number; y: number } | null>(null)
  const applyChosen = (patch: BulkPatch) => {
    const ids = new Set(chosen)
    commit((p) => withTasksPatched(p, ids, patch))
    setBulk(null)
  }
  const removeChosen = () => {
    const ids = new Set(chosen)
    commit((p) => withoutTasks(p, ids))
    setChosen(new Set())
    if (bubble && ids.has(bubble.id)) setBubble(null)
  }

  // One click chooses (edit mode) or marks the line; a second one on the same line in a moment opens the bubble.
  const press = (ev: React.MouseEvent, t: Task) => {
    const now = Date.now()
    const twice = last.current?.id === t.id && now - last.current.at < DOUBLE_MS
    last.current = twice ? null : { id: t.id, at: now }
    setActive(t.id)
    select(t.id)
    if (twice) return setBubble({ id: t.id, x: ev.clientX, y: ev.clientY })
    if (editMode) toggle(t.id)
  }

  const editing = bubble ? tasks.find((t) => t.id === bubble.id) : undefined

  // The Gantt chart: a double click on an empty spot adds a task (as the [+] at the top right does); the lines, the header and the controls keep their own double click.
  const blank = (ev: React.MouseEvent) => {
    if (!gantt) return
    if ((ev.target as Element).closest('.tg-row:not(.tg-grp), .tg-head, .tl-bar, .tl-selbar, .tl-stats, .task-bubble, input, select, textarea, button, a, label')) return
    add()
  }

  return (
    <>
      <div className="tasklist" onDoubleClick={blank}>
        <div className="tl-bar">
          <input
            type="search"
            className="tl-search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={tr('検索(件名・担当者・詳細・作成元など。スペースで複数語)')}
            aria-label={tr('タスクを検索')}
            autoComplete="off"
          />
          {fields.map((f) => (
            <label key={f.id} className="tl-ctl">
              {f.name}
              <select value={pick[f.id] ?? ''} onChange={(e) => setPick({ ...pick, [f.id]: e.target.value })} aria-label={tr('{name}で絞り込む', { name: f.name })}>
                <option value="">{tr('すべて')}</option>
                {f.options.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
                <option value={NOT_SET}>{tr('未設定')}</option>
              </select>
            </label>
          ))}
          {(tasks.some((t) => t.ai) || stored.ai) && (
            <label className="tl-ctl">
              {tr('作成')}
              <select value={stored.ai} onChange={(e) => setStored({ ai: e.target.value as TaskView['ai'] })} aria-label={tr('AI作成のタスクで絞り込む')}>
                <option value="">{tr('すべて')}</option>
                <option value="only">{tr('AI作成のみ')}</option>
                <option value="not">{tr('AI作成を除く')}</option>
              </select>
            </label>
          )}
          {(q || Object.keys(pick).length > 0 || stored.ai) && (
            <button className="btn" onClick={() => setStored({ q: '', pick: {}, ai: '' })} title={tr('検索の文字と区分の絞り込みを消します')}>
              {tr('条件をクリア')}
            </button>
          )}
          <label className="tl-ctl">
            {tr('表示順')}
            <select value={sortBy ?? ''} onChange={(e) => setView({ sortBy: (e.target.value || undefined) as TasklistDiagram['sortBy'] })}>
              <option value="">{tr('標準(未完了・優先度・開始日)')}</option>
              {[...SORT_KEYS, ...fields.map((f) => `${FIELD_GROUP}${f.id}` as const)].map((k) => (
                <option key={k} value={k}>
                  {sortKeyLabel(k, fields)}
                </option>
              ))}
            </select>
            <select value={diagram.sortDesc ? 'desc' : 'asc'} disabled={!sortBy} onChange={(e) => setView({ sortDesc: e.target.value === 'desc' || undefined })} aria-label={tr('昇順・降順')}>
              <option value="asc">{tr('昇順')}</option>
              <option value="desc">{tr('降順')}</option>
            </select>
          </label>
          <label className="tl-ctl">
            {tr('分類')}
            <select value={groupBy} onChange={(e) => setView({ groupBy: e.target.value as TaskGroupBy })}>
              {groupsOf(project).map((g) => (
                <option key={g} value={g}>
                  {groupLabel(g, fields)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {/* The figures of the tasks on show, on a line of their own. */}
        <div className="tl-stats dim" aria-label={tr('集計')}>
          {stats.map((s, i) => (
            <span key={s.label}>
              {i > 0 && ' / '}
              {s.label}: <b>{s.value}</b>
            </span>
          ))}
        </div>

        {editMode && (
          <div className="tl-selbar" role="toolbar" aria-label={tr('まとめて操作')}>
            <label className="tl-ctl">
              <input type="checkbox" checked={allChosen} disabled={!shownIds.length} onChange={() => setChosen(allChosen ? new Set() : new Set(shownIds))} />
              {tr('表示中をすべて選ぶ')}
            </label>
            <span className="dim">{tr('{n}件を選択中', { n: chosen.size })}</span>
            {chosen.size > 1 && (
              <button className="btn" onClick={(e) => setBulk({ x: e.currentTarget.getBoundingClientRect().left, y: e.currentTarget.getBoundingClientRect().bottom + 8 })}>
                {tr('まとめて編集')}
              </button>
            )}
            {chosen.size > 0 && <Confirm key={chosen.size} label={tr('選んだ{n}件を削除', { n: chosen.size })} onYes={removeChosen} />}
          </div>
        )}

        {bulk && chosen.size > 1 && <BulkEdit project={project} count={chosen.size} x={bulk.x} y={bulk.y} onApply={applyChosen} onClose={() => setBulk(null)} />}
        {!tasks.length && <div className="empty-hint">{tr('タスクはまだありません。オブジェクトや図を長押しして、アイコンから登録します')}</div>}
        {tasks.length > 0 && !shown.length && <div className="empty-hint">{tr('一致するタスクはありません')}</div>}
        {shown.length > 0 && work && (
          <WorkSummary
            tasks={shown}
            fields={fields}
            groups={diagram.workGroups ?? []}
            onGroups={(g) => setView({ workGroups: g.length === 1 && g[0] === 'task' ? undefined : g })}
            unit={unit}
            perDay={perDay}
            onOpen={(id) => setBubble({ id, x: Math.round(window.innerWidth / 2 - 200), y: 120 })}
          />
        )}
        {shown.length > 0 && gantt && (
          <TaskGantt
            cols={ganttCols}
            calendar={calendar}
            lines={lines}
            scale={diagram.ganttScale ?? 'day'}
            perDay={perDay}
            unit={unit}
            active={active}
            chosen={chosen}
            editMode={editMode}
            onPress={press}
            onToggle={toggle}
            onPeriod={(t, barId, start, end) => commit((p) => withTask(p, withPeriodSet(tasksOf(p).find((x) => x.id === t.id) ?? t, barId, start, end)), `task:${t.id}`)}
          />
        )}
        {shown.length > 0 && !gantt && !work && (
          <div className="tl-tablewrap" ref={wrap}>
            <table className="tl-table">
              <thead>
                <tr>
                  {editMode && <th className="c-sel" aria-label={tr('選択')} />}
                  {col('status') && <th className="c-status">{tr('状態')}</th>}
                  <th className="c-title">{tr('件名')}</th>
                  {col('prio') && <th className="c-prio">{tr('優先度')}</th>}
                  {shownFields.map((f) => (
                    <th key={f.id} className="c-field">
                      {f.name}
                    </th>
                  ))}
                  {col('who') && <th className="c-who">{tr('担当者')}</th>}
                  {col('start') && <th className="c-start">{tr('予定開始日')}</th>}
                  {col('hours') && <th className="c-hours">{tr('工数')}</th>}
                  {col('progress') && <th className="c-progress">{tr('進捗率')}</th>}
                  {col('from') && <th className="c-from">{tr('作成元')}</th>}
                </tr>
              </thead>
              <tbody>
                {start > 0 && (
                  <tr className="tl-pad" aria-hidden="true" style={{ height: start * rowH }}>
                    <td colSpan={colCount} />
                  </tr>
                )}
                {lines.slice(start, end).map((l) => {
                  if (l.task === undefined)
                    return (
                      <tr key={`g:${l.name}`} className="tl-grp">
                        <th colSpan={colCount}>
                          {l.name}
                          <span className="dim"> {l.count}</span>
                        </th>
                      </tr>
                    )
                  const t = l.task
                  return (
                    <tr
                      key={t.id}
                      className={`tl-row${t.status === 'done' ? ' done' : ''}${active === t.id ? ' active' : ''}${chosen.has(t.id) ? ' chosen' : ''}`}
                      onClick={(ev) => press(ev, t)}
                      aria-selected={chosen.has(t.id) || undefined}
                    >
                      {editMode && (
                        <td className="c-sel" onClick={(e) => e.stopPropagation()}>
                          <input type="checkbox" checked={chosen.has(t.id)} onChange={() => toggle(t.id)} aria-label={tr('選ぶ')} />
                        </td>
                      )}
                      {col('status') && (
                        <td className="c-status">
                          <span className={`tl-st ${t.status}`}>{statusLabel(t.status)}</span>
                        </td>
                      )}
                      <td className="c-title">
                        {t.title || tr('(件名なし)')}
                        {t.ai && (
                          <span className="tl-ai" title={tr('AIが作成したタスク')}>
                            AI
                          </span>
                        )}
                        {docOf(t.id).trim() && (
                          <span className="tl-md" title={tr('Markdown(F3)があります')}>
                            MD
                          </span>
                        )}
                      </td>
                      {col('prio') && <td className={`c-prio ${t.priority}`}>{t.priority ? priorityLabel(t.priority) : ''}</td>}
                      {shownFields.map((f) => (
                        <td key={f.id} className="c-field">
                          {t.fields?.[f.id] ?? ''}
                        </td>
                      ))}
                      {col('who') && <td className="c-who">{t.assignee}</td>}
                      {col('start') && <td className="c-start">{t.start}</td>}
                      {col('hours') && <td className="c-hours">{t.hours !== null ? formatHours(t.hours, unit, perDay) : ''}</td>}
                      {col('progress') && <td className="c-progress">{doneOf(t)}%</td>}
                      {col('from') && <td className="c-from dim">{t.origin ? originText(project, t) : ''}</td>}
                    </tr>
                  )
                })}
                {end < lines.length && (
                  <tr className="tl-pad" aria-hidden="true" style={{ height: (lines.length - end) * rowH }}>
                    <td colSpan={colCount} />
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
        <p className="dim tl-hint">{tr('行をダブルクリック(ダブルタップ)すると、編集の吹き出しが開きます。行を選んで F3 を押すと、そのタスクの Markdown を書けます')}</p>

        {bubble && editing && (
          <TaskBubble
            key={editing.id}
            at={bubble}
            project={project}
            task={editing}
            onChange={edit}
            onMarkdown={() => (setBubble(null), show(editing.id))}
            onOpenOrigin={editing.origin && project.diagrams.some((d) => d.id === editing.origin!.diagramId) ? () => (setBubble(null), openDiagram(editing.origin!.diagramId)) : undefined}
            onDelete={() => {
              commit((p) => withoutTask(p, editing.id))
              setBubble(null)
            }}
            onClose={() => setBubble(null)}
          />
        )}
      </div>
      {gantt && <AddButton onClick={add} />}
    </>
  )
}

// The editing bubble of one task, beside where it was double clicked; changes are kept as they are made.
function TaskBubble({
  at,
  project,
  task,
  onChange,
  onMarkdown,
  onOpenOrigin,
  onDelete,
  onClose,
}: {
  at: { x: number; y: number }
  project: Parameters<typeof TaskForm>[0]['project']
  task: Task
  onChange: (t: Task) => void
  onMarkdown: () => void
  onOpenOrigin?: () => void
  onDelete: () => void
  onClose: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    const away = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    window.addEventListener('keydown', key)
    window.addEventListener('pointerdown', away, true)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('pointerdown', away, true)
    }
  }, [onClose])
  const width = Math.min(440, window.innerWidth - 16)
  const left = Math.max(8, Math.min(at.x - 24, window.innerWidth - width - 8))
  const top = Math.max(8, Math.min(at.y + 12, window.innerHeight - 220))
  return (
    <div ref={ref} className="task-bubble" role="dialog" aria-label={tr('タスクを編集')} style={{ left, top, width, maxHeight: `calc(100vh - ${top + 8}px)` }}>
      <TaskForm project={project} task={task} onChange={onChange} autoFocus />
      <div className="row task-actions">
        <button className="btn" onClick={onClose}>
          {tr('閉じる')}
        </button>
        <button className="btn" onClick={onMarkdown} title={tr('このタスクの詳細をMarkdownで書く(F3)')}>
          Markdown
        </button>
        {onOpenOrigin && (
          <button className="btn" onClick={onOpenOrigin}>
            {tr('作成元を開く')}
          </button>
        )}
        <Confirm label={tr('このタスクを削除')} onYes={onDelete} />
      </div>
    </div>
  )
}
