import { tr } from '../i18n'
import { docName, DIAGRAM_DOC } from '../docs/docs'
import { modelOf } from '../diagrams/models'
import type { Diagram, Project, Task, TaskGroupBy, TaskOrigin, TaskSortKey, HoursUnit } from '../types'
import { actualOf } from './work'
import { FIELD_GROUP, formatHours, newTasklist, STATUSES, PRIORITIES, priorityLabel, statusLabel } from './model'

// What the app does with tasks: where one is made from, which belong to an object, how the list is classified, and the CSV for Redmine / Backlog.

export const tasksOf = (p: Project): Task[] => p.tasks ?? []

// The Markdown written for a task (F3), kept in the docs of the task list diagram under the id of the task.
// The Markdown of a task is kept in the Gantt chart it was written in (there can be several): the first one that has it.
export const docOfTask = (p: Project, id: string): string => p.diagrams.find((d) => d.type === 'tasklist' && d.docs?.[id])?.docs?.[id] ?? ''

// The kind of an object ("画面", "テーブル"...), from what the diagram kind knows of it.
function kindOfObject(project: Project, d: Diagram, id: string): string {
  const own = modelOf(d.type)?.objectKind?.(d, id)
  if (own) return own
  const e = project.entities?.find((x) => x.id === id)
  if (e) return e.kind === 'view' ? tr('ビュー') : tr('テーブル')
  return ''
}

// What the person had chosen when registering: `objectId` is DIAGRAM_DOC (or empty) for the diagram itself.
export function originOf(project: Project, d: Diagram, objectId: string): TaskOrigin {
  const whole = !objectId || objectId === DIAGRAM_DOC
  return {
    diagramId: d.id,
    diagramName: d.name,
    diagramType: d.type,
    objectId: whole ? '' : objectId,
    objectName: whole ? '' : docName(project, d, objectId),
    objectKind: whole ? '' : kindOfObject(project, d, objectId),
  }
}

// The tasks made from that object (or from the diagram itself when `objectId` is empty).
export const tasksFor = (p: Project, diagramId: string, objectId: string): Task[] =>
  tasksOf(p).filter((t) => t.origin?.diagramId === diagramId && (t.origin.objectId || '') === (objectId === DIAGRAM_DOC ? '' : objectId))

export function withTask(p: Project, task: Task): Project {
  const list = tasksOf(p)
  const next = { ...task, updatedAt: Date.now() }
  return { ...p, tasks: list.some((t) => t.id === task.id) ? list.map((t) => (t.id === task.id ? next : t)) : [...list, next] }
}
export function withoutTask(p: Project, id: string): Project {
  const tasks = tasksOf(p).filter((t) => t.id !== id)
  if (tasks.length) return { ...p, tasks }
  const { tasks: _drop, ...rest } = p
  return rest as Project
}

// Many tasks at once, in one pass over the list (one by one it would be the square of the number of tasks).
export function withoutTasks(p: Project, ids: Set<string>): Project {
  const tasks = tasksOf(p).filter((t) => !ids.has(t.id))
  if (tasks.length) return { ...p, tasks }
  const { tasks: _drop, ...rest } = p
  return rest as Project
}
export function withTasksPatched(p: Project, ids: Set<string>, patch: BulkPatch): Project {
  const now = Date.now()
  return { ...p, tasks: tasksOf(p).map((t) => (ids.has(t.id) ? { ...applyBulk(t, patch), updatedAt: now } : t)) }
}

// The first Gantt chart of the project (there can be several), made when there is none.
export function ensureTasklist(p: Project): { project: Project; id: string } {
  const found = p.diagrams.find((d) => d.type === 'tasklist')
  if (found) return { project: p, id: found.id }
  const d = newTasklist(tr('ガントチャート'))
  return { project: { ...p, diagrams: [...p.diagrams, d] }, id: d.id }
}

// ---- classification ----

const diagramTypeLabel = (t: TaskOrigin['diagramType']) => modelOf(t)?.label ?? ''
const NONE = () => tr('(なし)')

// The name of the group a task falls in. Auto: the kind of diagram it was made in and the kind of object chosen there.
export function classOf(t: Task, by: TaskGroupBy): string {
  const o = t.origin
  if (by === 'none') return ''
  if (by.startsWith(FIELD_GROUP)) return t.fields?.[by.slice(FIELD_GROUP.length)] || tr('未設定')
  switch (by) {
    case 'auto':
      if (!o) return tr('その他(作成元なし)')
      return o.objectKind ? `${diagramTypeLabel(o.diagramType)} › ${o.objectKind}` : o.objectId ? diagramTypeLabel(o.diagramType) : `${diagramTypeLabel(o.diagramType)} › ${tr('図全体')}`
    case 'diagram':
      return o ? o.diagramName || diagramTypeLabel(o.diagramType) : tr('その他(作成元なし)')
    case 'kind':
      return o?.objectKind || (o && !o.objectId ? tr('図全体') : NONE())
    case 'priority':
      return priorityLabel(t.priority)
    case 'assignee':
      return t.assignee || tr('未割り当て')
    case 'status':
      return statusLabel(t.status)
    default:
      return ''
  }
}

const PRIO_RANK = (t: Task) => (t.priority ? PRIORITIES.indexOf(t.priority) + 1 : 0)
// Tasks within a group: undone first, then the higher priority, then the earlier start, then as made.
export function sortTasks(list: Task[]): Task[] {
  return [...list].sort(
    (a, b) => Number(a.status === 'done') - Number(b.status === 'done') || PRIO_RANK(b) - PRIO_RANK(a) || (a.start || '9999').localeCompare(b.start || '9999') || a.createdAt - b.createdAt,
  )
}

export interface TaskGroup {
  name: string
  tasks: Task[]
}
export interface TaskSort {
  by?: TaskSortKey
  desc?: boolean
}
// The place of a task in the order by an item: a number, or null when the task has none (those are last, either way).
function sortValue(t: Task, key: TaskSortKey, fields: Project['taskFields']): number | string | null {
  switch (key) {
    case 'status':
      return STATUSES.indexOf(t.status)
    case 'priority':
      return t.priority ? PRIORITIES.indexOf(t.priority) : null
    case 'start':
      return t.start || null
    case 'hours':
      return t.hours
    case 'progress':
      return t.status === 'done' ? 100 : (t.progress ?? 0)
    default: {
      const f = fields?.find((x) => `${FIELD_GROUP}${x.id}` === key)
      const i = f ? f.options.indexOf(t.fields?.[f.id] ?? '') : -1
      return i < 0 ? null : i
    }
  }
}
// The tasks in the order of an item (a fixed one, or a task field in the order of its choices); what has none is last either way, ties in the usual order.
export function sortByField(list: Task[], sort: TaskSort, fields: Project['taskFields'] = []): Task[] {
  const key = sort.by
  if (!key || (key.startsWith(FIELD_GROUP) && !fields?.some((x) => `${FIELD_GROUP}${x.id}` === key))) return sortTasks(list)
  const dir = sort.desc ? -1 : 1
  return sortTasks(list).sort((a, b) => {
    const x = sortValue(a, key, fields)
    const y = sortValue(b, key, fields)
    if (x === null || y === null) return Number(x === null) - Number(y === null)
    return (typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number)) * dir
  })
}

export function groupTasks(list: Task[], by: TaskGroupBy, fields: Project['taskFields'] = [], sort: TaskSort = {}): TaskGroup[] {
  const map = new Map<string, Task[]>()
  for (const t of list) {
    const k = classOf(t, by)
    map.set(k, [...(map.get(k) ?? []), t])
  }
  const names = [...map.keys()]
  if (by === 'none') return names.length ? [{ name: '', tasks: sortByField(list, sort, fields) }] : []
  if (by === 'priority') names.sort((a, b) => rank(b) - rank(a))
  else if (by.startsWith(FIELD_GROUP)) {
    // The order of the values as the project listed them; what is not set comes last.
    const options = fields?.find((f) => `${FIELD_GROUP}${f.id}` === by)?.options ?? []
    const pos = (n: string) => (options.includes(n) ? options.indexOf(n) : n === tr('未設定') ? 1e6 : 1e5)
    names.sort((a, b) => pos(a) - pos(b) || a.localeCompare(b, 'ja'))
  } else names.sort((a, b) => a.localeCompare(b, 'ja'))
  // Grouped by the field the order is by: the groups follow it too, the other way round when descending (what is not set stays last).
  if (sort.desc && sort.by === by && by.startsWith(FIELD_GROUP)) {
    const unset = tr('未設定')
    names.splice(0, names.length, ...names.filter((n) => n !== unset).reverse(), ...names.filter((n) => n === unset))
  }
  return names.map((name) => ({ name, tasks: sortByField(map.get(name)!, sort, fields) }))
}
const rank = (label: string) => {
  const p = PRIORITIES.find((x) => priorityLabel(x) === label)
  return p ? PRIORITIES.indexOf(p) + 1 : 0
}

// Search: every word (split at spaces) must be found, in any case, anywhere in the title, the description, the Markdown (`doc`), the assignee, where it came from, its state, priority or start.
export function matchTask(t: Task, query: string, doc = ''): boolean {
  const words = query
    .toLowerCase()
    .split(/[\s\u3000]+/)
    .filter(Boolean)
  if (!words.length) return true
  const o = t.origin
  const hay = [
    t.title,
    t.note,
    doc,
    t.assignee,
    ...Object.values(t.fields ?? {}),
    o?.diagramName,
    o?.objectName,
    o?.objectKind,
    o && modelOf(o.diagramType)?.label,
    statusLabel(t.status),
    t.priority && priorityLabel(t.priority),
    t.start,
    t.hours === null ? '' : `${t.hours}h`,
  ]
    .filter(Boolean)
    .join('\n')
    .toLowerCase()
  return words.every((w) => hay.includes(w))
}

// The names already given to tasks (offered when choosing who does one).
export const assigneesOf = (p: Project): string[] =>
  [
    ...new Set(
      tasksOf(p)
        .map((t) => t.assignee)
        .filter(Boolean),
    ),
  ].sort((a, b) => a.localeCompare(b, 'ja'))

// ---- CSV for other tools ----

export type CsvFormat = 'redmine' | 'backlog' | 'plain'
export interface CsvOptions {
  format: CsvFormat
  // Redmine's names of priorities and statuses follow its language.
  redmineLang?: 'ja' | 'en'
  includeDone: boolean
}

const cell = (v: string | number | null): string => {
  const s = v === null ? '' : String(v)
  return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const line = (cols: (string | number | null)[]) => cols.map(cell).join(',')

const fromText = (project: Project, t: Task): string => {
  const o = t.origin
  if (!o) return ''
  const d = project.diagrams.find((x) => x.id === o.diagramId)
  const where = [d?.name ?? o.diagramName, o.objectName && `${o.objectName}${o.objectKind ? `(${o.objectKind})` : ''}`].filter(Boolean).join(' › ')
  return `${tr('作成元')}: ${where}`
}
// The description sent to the other tool: what was written, then where the task came from.
export const descriptionOf = (project: Project, t: Task): string => [t.note.trim(), docOfTask(project, t.id).trim(), fromText(project, t)].filter(Boolean).join('\n\n')

const REDMINE = {
  ja: { priority: { low: '低め', normal: '通常', high: '高め', urgent: '急いで' }, status: { todo: '新規', doing: '進行中', done: '終了' } },
  en: { priority: { low: 'Low', normal: 'Normal', high: 'High', urgent: 'Urgent' }, status: { todo: 'New', doing: 'In Progress', done: 'Closed' } },
} as const
const BACKLOG = { priority: { low: '低', normal: '中', high: '高', urgent: '高' }, status: { todo: '未対応', doing: '処理中', done: '完了' } } as const

// CSV text (no byte order mark: the download adds it) of the tasks, with a header row, lines ending in CRLF.
// The progress as it counts: a task that is done is 100.
export const doneOf = (t: Task): number => (t.status === 'done' ? 100 : (t.progress ?? 0))
// Redmine takes the % done in tens by default.
const redmineDone = (t: Task): number => Math.floor(doneOf(t) / 10) * 10
export function tasksToCsv(project: Project, tasks: Task[], o: CsvOptions): string {
  const list = sortTasks(tasks).filter((t) => o.includeDone || t.status !== 'done')
  const rows: (string | number | null)[][] = []
  if (o.format === 'redmine') {
    const w = REDMINE[o.redmineLang ?? 'ja']
    rows.push(
      o.redmineLang === 'en'
        ? ['Subject', 'Description', 'Priority', 'Assignee', 'Start date', 'Estimated time', 'Status', 'Category', '% Done']
        : ['題名', '説明', '優先度', '担当者', '開始日', '予定工数', 'ステータス', 'カテゴリ', '進捗率'],
    )
    for (const t of list)
      rows.push([t.title, descriptionOf(project, t), t.priority ? w.priority[t.priority] : '', t.assignee, t.start, t.hours, w.status[t.status], classOf(t, 'auto'), redmineDone(t)])
  } else if (o.format === 'backlog') {
    rows.push(['件名', '詳細', '開始日', '予定時間', '種別', 'カテゴリー', '優先度', '状態', '担当者'])
    for (const t of list)
      rows.push([
        t.title,
        descriptionOf(project, t),
        t.start.replace(/-/g, '/'),
        t.hours,
        'タスク',
        classOf(t, 'auto'),
        t.priority ? BACKLOG.priority[t.priority] : '中',
        BACKLOG.status[t.status],
        t.assignee,
      ])
  } else {
    rows.push([tr('件名'), tr('説明'), tr('状態'), tr('優先度'), tr('担当者'), tr('予定開始日'), tr('予定工数(時間)'), tr('作成元の図'), tr('作成元のオブジェクト'), tr('分類'), tr('進捗率(%)')])
    for (const t of list)
      rows.push([
        t.title,
        t.note,
        statusLabel(t.status),
        t.priority ? priorityLabel(t.priority) : '',
        t.assignee,
        t.start,
        t.hours,
        t.origin?.diagramName ?? '',
        t.origin?.objectName ?? '',
        classOf(t, 'auto'),
        doneOf(t),
      ])
  }
  // The task fields of the project follow as columns of their own (named by the field; map them to custom fields in the other tool).
  const extra = project.taskFields ?? []
  if (extra.length) {
    rows[0].push(...extra.map((f) => f.name))
    list.forEach((t, i) => rows[i + 1].push(...extra.map((f) => t.fields?.[f.id] ?? '')))
  }
  return rows.map(line).join('\r\n') + '\r\n'
}

export const NOT_SET = '\u0000none'
// Whether a task has the value wanted for each field (`pick`: by the id of the field; empty takes any, NOT_SET takes the tasks that have none).
export const matchFields = (t: Task, pick: Record<string, string>): boolean => Object.entries(pick).every(([id, want]) => !want || (want === NOT_SET ? !t.fields?.[id] : t.fields?.[id] === want))

export interface TaskStat {
  label: string
  value: string
}
// The figures of the list, as many as can be told apart: the counts by state, the hours, the priorities, the assignees, what lacks a date or hours, and the fields of the project.
export function taskStats(list: Task[], fields: Project['taskFields'] = [], unit: HoursUnit = 'h', perDay = 8): TaskStat[] {
  const hoursOf = (h: number) => formatHours(h, unit, perDay)
  const open = list.filter((t) => t.status !== 'done')
  const done = list.length - open.length
  const sum = (l: Task[]) => l.reduce((n, t) => n + (t.hours ?? 0), 0)
  const out: TaskStat[] = [
    { label: tr('合計'), value: tr('{n}件', { n: list.length }) },
    { label: tr('完了'), value: tr('{n}件', { n: done }) },
    { label: tr('未完了'), value: tr('{n}件', { n: open.length }) },
    { label: tr('進行中'), value: tr('{n}件', { n: list.filter((t) => t.status === 'doing').length }) },
    { label: tr('未着手'), value: tr('{n}件', { n: list.filter((t) => t.status === 'todo').length }) },
    { label: tr('進捗'), value: list.length ? `${Math.round((done / list.length) * 100)}%` : '-' },
    { label: tr('平均進捗率'), value: list.length ? `${Math.round(list.reduce((n, t) => n + doneOf(t), 0) / list.length)}%` : '-' },
    { label: tr('合計工数'), value: hoursOf(sum(list)) },
    { label: tr('未完了工数'), value: hoursOf(sum(open)) },
    { label: tr('完了工数'), value: hoursOf(sum(list.filter((t) => t.status === 'done'))) },
    ...(list.some((t) => t.works?.length) ? [{ label: tr('実績工数'), value: hoursOf(list.reduce((n, t) => n + actualOf(t), 0)) }] : []),
    { label: tr('工数未入力'), value: tr('{n}件', { n: open.filter((t) => t.hours === null).length }) },
    { label: tr('開始日未入力'), value: tr('{n}件', { n: open.filter((t) => !t.start).length }) },
    { label: tr('担当者未定'), value: tr('{n}件', { n: open.filter((t) => !t.assignee).length }) },
  ]
  const prio = PRIORITIES.map((p) => ({ p, n: open.filter((t) => t.priority === p).length })).filter((x) => x.n)
  if (prio.length)
    out.push({
      label: tr('未完了の優先度'),
      value: [...prio]
        .reverse()
        .map((x) => `${priorityLabel(x.p)} ${x.n}`)
        .join(' '),
    })
  const who = new Map<string, number>()
  for (const t of open) who.set(t.assignee || '', (who.get(t.assignee || '') ?? 0) + 1)
  const named = [...who].filter(([k]) => k).sort((a, b) => b[1] - a[1])
  if (named.length) out.push({ label: tr('担当者別(未完了)'), value: named.map(([k, n]) => `${k} ${n}`).join(' ') })
  for (const f of fields ?? []) {
    const counts = f.options.map((o) => ({ o, n: list.filter((t) => t.fields?.[f.id] === o).length })).filter((x) => x.n)
    const none = list.filter((t) => !t.fields?.[f.id]).length
    if (none) counts.push({ o: tr('未設定'), n: none })
    if (counts.length) out.push({ label: f.name, value: counts.map((x) => `${x.o} ${x.n}`).join(' ') })
  }
  return out
}

// What the bulk edit writes: only the items given (the title and the description are never bulk edited). A field's value of '' clears it.
export interface BulkPatch {
  status?: Task['status']
  priority?: Task['priority']
  assignee?: string
  start?: string
  hours?: number | null
  progress?: number
  fields?: Record<string, string>
}
export function applyBulk(task: Task, patch: BulkPatch): Task {
  const { fields, ...rest } = patch
  const next: Task = { ...task, ...rest }
  // A new start replaces the planned periods: the task is planned from that day again.
  if (rest.start !== undefined && next.periods) delete next.periods
  if (fields) {
    const all = { ...(task.fields ?? {}) }
    for (const [id, v] of Object.entries(fields)) {
      if (v) all[id] = v
      else delete all[id]
    }
    next.fields = all
  }
  return next
}
