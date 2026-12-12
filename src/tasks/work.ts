import { tr } from '../i18n'
import { uid } from '../util'
import { FIELD_GROUP } from './model'
import type { Task, TaskField, TaskWork } from '../types'

// The actual effort of a task: the work done on it, a line for a day and a person. Pure functions; the panel and the summary use them.

export const worksOf = (t: Pick<Task, 'works'>): TaskWork[] => t.works ?? []
export const actualOf = (t: Pick<Task, 'works'>): number => Math.round(worksOf(t).reduce((n, w) => n + w.hours, 0) * 100) / 100
export const newWork = (o: Partial<TaskWork> = {}): TaskWork => ({ id: uid(), date: '', hours: 0, who: '', note: '', ...o })
// The task with its works replaced (none left: the key is dropped).
export function withWorks(t: Task, works: TaskWork[]): Task {
  const { works: _drop, ...rest } = t
  return works.length ? { ...rest, works } : rest
}
export const todayText = (): string => {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}

export type WorkBy = 'task' | 'who' | 'day' | 'month'
export const WORK_BYS: WorkBy[] = ['task', 'who', 'day', 'month']
export interface WorkRow {
  key: string
  // What the row is: a task title, a person, a day, a month ('' for no person).
  label: string
  // Hours worked in the period.
  actual: number
  // The planned effort of the task (by task only; null for the others).
  plan: number | null
  // How many entries.
  count: number
}
const round2 = (n: number) => Math.round(n * 100) / 100

// The work of the tasks in a period (`month` 'YYYY-MM', or '' for all of it), added up by task, person, day or month. A person is who did the work (the assignee of the task when the entry has none).
export function summarizeWork(tasks: Task[], by: WorkBy, month = ''): { rows: WorkRow[]; total: number; plan: number } {
  const rows = new Map<string, WorkRow>()
  let total = 0
  for (const t of tasks) {
    for (const w of worksOf(t)) {
      if (month && !w.date.startsWith(month)) continue
      const who = w.who || t.assignee
      const [key, label] = by === 'task' ? [t.id, t.title] : by === 'who' ? [who, who] : by === 'day' ? [w.date, w.date] : [w.date.slice(0, 7), w.date.slice(0, 7)]
      const row = rows.get(key) ?? { key, label, actual: 0, plan: by === 'task' ? (t.hours ?? 0) : null, count: 0 }
      row.actual = round2(row.actual + w.hours)
      row.count++
      rows.set(key, row)
      total = round2(total + w.hours)
    }
  }
  const list = [...rows.values()]
  // Days and months run in date order; tasks and people, the most work first.
  list.sort(by === 'day' || by === 'month' ? (a, b) => a.key.localeCompare(b.key) : (a, b) => b.actual - a.actual || a.label.localeCompare(b.label))
  const plan =
    by === 'task'
      ? round2(list.reduce((n, r) => n + (r.plan ?? 0), 0))
      : round2(tasks.filter((t) => worksOf(t).some((w) => !month || w.date.startsWith(month))).reduce((n, t) => n + (t.hours ?? 0), 0))
  return { rows: list, total, plan }
}

// The months that have work, newest first (for choosing the period).
export const workMonths = (tasks: Task[]): string[] => [...new Set(tasks.flatMap((t) => worksOf(t).map((w) => w.date.slice(0, 7))))].sort().reverse()

// Grouping the work in levels, in the order the person chose: each level is the person (`who`), a task field (`field:<id>`), the task, the month or the day.
export const workGroupKeys = (fields: TaskField[]): string[] => ['who', ...fields.map((f) => `${FIELD_GROUP}${f.id}`), 'task', 'month', 'day']
export const DEFAULT_WORK_GROUPS = ['task']
export const workGroupLabel = (k: string, fields: TaskField[]): string =>
  k.startsWith(FIELD_GROUP)
    ? (fields.find((f) => `${FIELD_GROUP}${f.id}` === k)?.name ?? '')
    : (({ who: tr('担当者'), task: tr('タスク'), month: tr('月'), day: tr('日付') } as Record<string, string>)[k] ?? k)

export interface WorkNode {
  // Unique in the tree (the keys of the levels above joined).
  id: string
  key: string
  label: string
  level: number
  actual: number
  // The planned effort of the tasks that worked in it, each counted once.
  plan: number
  count: number
  // The task, at a level of tasks (to open it).
  taskId?: string
  children: WorkNode[]
}
interface Entry {
  t: Task
  w: TaskWork
}
function valueOf(k: string, e: Entry): [string, string] {
  if (k === 'task') return [e.t.id, e.t.title]
  if (k === 'who') {
    const who = e.w.who || e.t.assignee
    return [who, who]
  }
  if (k === 'month') return [e.w.date.slice(0, 7), e.w.date.slice(0, 7)]
  if (k === 'day') return [e.w.date, e.w.date]
  const v = e.t.fields?.[k.slice(FIELD_GROUP.length)] ?? ''
  return [v, v]
}
// The work of the tasks in a period, grouped by the levels (none: one level of tasks); `rows` are the first level, `children` the next.
export function groupWork(tasks: Task[], levels: string[], month = ''): { rows: WorkNode[]; total: number; plan: number } {
  const keys = levels.length ? levels : DEFAULT_WORK_GROUPS
  const entries: Entry[] = tasks.flatMap((t) =>
    worksOf(t)
      .filter((w) => !month || w.date.startsWith(month))
      .map((w) => ({ t, w })),
  )
  const build = (list: Entry[], level: number, parent: string): WorkNode[] => {
    const k = keys[level]
    const groups = new Map<string, { label: string; list: Entry[] }>()
    for (const e of list) {
      const [key, label] = valueOf(k, e)
      const g = groups.get(key) ?? { label, list: [] }
      g.list.push(e)
      groups.set(key, g)
    }
    const nodes = [...groups].map(([key, g]): WorkNode => {
      const ids = new Map(g.list.map((e) => [e.t.id, e.t.hours ?? 0]))
      return {
        id: `${parent}/${key}`,
        key,
        label: g.label,
        level,
        actual: round2(g.list.reduce((n, e) => n + e.w.hours, 0)),
        plan: round2([...ids.values()].reduce((n, h) => n + h, 0)),
        count: g.list.length,
        ...(k === 'task' ? { taskId: key } : {}),
        children: level + 1 < keys.length ? build(g.list, level + 1, `${parent}/${key}`) : [],
      }
    })
    // Days and months run in date order; the rest, the most work first.
    nodes.sort(k === 'day' || k === 'month' ? (a, b) => a.key.localeCompare(b.key) : (a, b) => b.actual - a.actual || a.label.localeCompare(b.label))
    return nodes
  }
  return {
    rows: build(entries, 0, ''),
    total: round2(entries.reduce((n, e) => n + e.w.hours, 0)),
    plan: round2([...new Map(entries.map((e) => [e.t.id, e.t.hours ?? 0])).values()].reduce((n, h) => n + h, 0)),
  }
}
// The nodes in the order of the table: a group, then what is in it.
export const flattenWork = (rows: WorkNode[]): WorkNode[] => rows.flatMap((r) => [r, ...flattenWork(r.children)])
