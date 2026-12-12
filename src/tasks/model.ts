import { tr } from '../i18n'
import { MAX_PERIODS, sortPeriods } from './periods'
import type { TaskPeriod, CalendarDay, GanttScale, HolidayCountry, TaskWork, HoursUnit, Project, Task, TaskField, TaskGroupBy, TaskSortKey, TaskPriority, TasklistDiagram, TaskStatus } from '../types'
import { uid } from '../util'

// The data of tasks and of the task list diagram, with no knowledge of the other diagram kinds (see ./tasks.ts for what needs them).

export const STATUSES: TaskStatus[] = ['todo', 'doing', 'done']
export const PRIORITIES: TaskPriority[] = ['low', 'normal', 'high', 'urgent']
export const statusLabel = (s: TaskStatus) => ({ todo: tr('未着手'), doing: tr('進行中'), done: tr('完了') })[s]
export const priorityLabel = (p: TaskPriority | '') => (p ? { low: tr('低'), normal: tr('通常'), high: tr('高'), urgent: tr('緊急') }[p] : tr('指定なし'))
export const GROUPS: TaskGroupBy[] = ['none', 'auto', 'diagram', 'kind', 'priority', 'assignee', 'status']
export const FIELD_GROUP = 'field:'
export const SORT_KEYS: TaskSortKey[] = ['status', 'priority', 'start', 'hours', 'progress']
export const sortKeyLabel = (k: TaskSortKey, fields: TaskField[] = []) =>
  k.startsWith(FIELD_GROUP)
    ? (fields.find((f) => `${FIELD_GROUP}${f.id}` === k)?.name ?? '')
    : ({ status: tr('状態'), priority: tr('優先度'), start: tr('予定開始日'), hours: tr('予定工数'), progress: tr('進捗率') } as Record<string, string>)[k]
export const MAX_FIELDS = 12
export const MAX_OPTIONS = 60
// The ways to group, with the project's task fields after the fixed ones.
export const groupsOf = (p: Pick<Project, 'taskFields'>): TaskGroupBy[] => [...GROUPS, ...(p.taskFields ?? []).map((f): TaskGroupBy => `${FIELD_GROUP}${f.id}`)]
export const groupLabel = (g: TaskGroupBy, fields: TaskField[] = []) =>
  g.startsWith(FIELD_GROUP)
    ? (fields.find((f) => `${FIELD_GROUP}${f.id}` === g)?.name ?? '')
    : (
        {
          none: tr('分類しない(全体を並べる)'),
          auto: tr('自動(作成元の種類)'),
          diagram: tr('作成元の図'),
          kind: tr('オブジェクトの種類'),
          priority: tr('優先度'),
          assignee: tr('担当者'),
          status: tr('状態'),
        } as Record<string, string>
      )[g]

export const newTask = (o: Partial<Task> = {}): Task => {
  const now = Date.now()
  return { id: uid(), title: '', note: '', status: 'todo', priority: '', assignee: '', start: '', hours: null, progress: 0, fields: {}, origin: null, createdAt: now, updatedAt: now, ...o }
}

const DATE = /^\d{4}-\d{2}-\d{2}$/
export const MAX_WORKS = 500
export function normalizePeriods(raw: unknown): TaskPeriod[] {
  return sortPeriods(
    (Array.isArray(raw) ? raw : [])
      .filter((p) => p && typeof p === 'object' && DATE.test(String(p.start ?? '')) && DATE.test(String(p.end ?? '')))
      .slice(0, MAX_PERIODS)
      // An end before its start is taken the other way round.
      .map((p) => {
        const [start, end] = String(p.start) <= String(p.end) ? [String(p.start), String(p.end)] : [String(p.end), String(p.start)]
        return { id: typeof p.id === 'string' && p.id ? p.id : uid(), start, end }
      }),
  )
}
// The days set by the people: one entry for a date (the last one wins), in date order.
export function normalizeCalendar(raw: unknown): CalendarDay[] {
  const byDate = new Map<string, CalendarDay>()
  for (const c of Array.isArray(raw) ? raw : []) {
    if (!c || typeof c !== 'object' || !DATE.test(String(c.date ?? '')) || (c.kind !== 'off' && c.kind !== 'work')) continue
    byDate.set(String(c.date), { date: String(c.date), kind: c.kind, name: String(c.name ?? '').slice(0, 40) })
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 366)
}
export function normalizeWorks(raw: unknown): TaskWork[] {
  return (Array.isArray(raw) ? raw : [])
    .filter((w) => w && typeof w === 'object' && DATE.test(String(w.date ?? '')) && typeof w.hours === 'number' && Number.isFinite(w.hours) && w.hours >= 0 && w.hours <= 1000)
    .slice(0, MAX_WORKS)
    .map((w) => ({
      id: typeof w.id === 'string' && w.id ? w.id : uid(),
      date: String(w.date),
      hours: Math.round(w.hours * 100) / 100,
      who: String(w.who ?? '').slice(0, 100),
      note: String(w.note ?? '').slice(0, 500),
    }))
}
export function normalizeTask(raw: Partial<Task> & Record<string, any>): Task {
  const o = raw.origin
  const origin =
    o && typeof o === 'object' && typeof o.diagramId === 'string'
      ? {
          diagramId: o.diagramId,
          diagramName: String(o.diagramName ?? ''),
          diagramType: o.diagramType,
          objectId: String(o.objectId ?? ''),
          objectName: String(o.objectName ?? ''),
          objectKind: String(o.objectKind ?? ''),
        }
      : null
  const progress = typeof raw.progress === 'number' && Number.isFinite(raw.progress) ? Math.min(100, Math.max(0, Math.round(raw.progress / 5) * 5)) : 0
  const periods = normalizePeriods(raw.periods)
  const hours = typeof raw.hours === 'number' && Number.isFinite(raw.hours) && raw.hours >= 0 ? Math.round(raw.hours * 100) / 100 : null
  return {
    id: typeof raw.id === 'string' && raw.id ? raw.id : uid(),
    title: String(raw.title ?? '').slice(0, 300),
    note: String(raw.note ?? '').slice(0, 20_000),
    status: STATUSES.includes(raw.status as TaskStatus) ? (raw.status as TaskStatus) : 'todo',
    priority: PRIORITIES.includes(raw.priority as TaskPriority) ? (raw.priority as TaskPriority) : '',
    assignee: String(raw.assignee ?? '').slice(0, 100),
    start: periods.length ? periods[0].start : DATE.test(String(raw.start ?? '')) ? String(raw.start) : '',
    hours,
    progress,
    fields: Object.fromEntries(
      Object.entries(raw.fields && typeof raw.fields === 'object' && !Array.isArray(raw.fields) ? raw.fields : {})
        .filter(([, v]) => typeof v === 'string' && v !== '')
        .map(([k, v]) => [k, String(v).slice(0, 100)]),
    ),
    origin,
    ...(raw.ai === true ? { ai: true } : {}),
    ...(periods.length ? { periods } : {}),
    ...(normalizeWorks(raw.works).length ? { works: normalizeWorks(raw.works) } : {}),
    createdAt: Number.isFinite(raw.createdAt) ? raw.createdAt! : Date.now(),
    updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt! : Date.now(),
  }
}

export const newTasklist = (name: string): TasklistDiagram => ({ id: uid(), type: 'tasklist', name, notes: [], groupBy: 'auto', hideDone: false })
export const normalizeTasklist = (raw: Record<string, any>, base: { id: string; name: string }): TasklistDiagram => ({
  ...base,
  type: 'tasklist',
  notes: Array.isArray(raw.notes) ? raw.notes : [],
  groupBy: GROUPS.includes(raw.groupBy) || (typeof raw.groupBy === 'string' && raw.groupBy.startsWith(FIELD_GROUP)) ? raw.groupBy : 'auto',
  hideDone: raw.hideDone === true,
  ...(perDayOk(raw.hoursPerDay) && raw.hoursPerDay !== DEFAULT_HOURS_PER_DAY ? { hoursPerDay: Math.round(raw.hoursPerDay * 100) / 100 } : {}),
  ...(HOURS_UNITS.includes(raw.hoursUnit) && raw.hoursUnit !== 'h' ? { hoursUnit: raw.hoursUnit as HoursUnit } : {}),
  ...(Array.isArray(raw.hiddenColumns) && raw.hiddenColumns.some((c: unknown) => typeof c === 'string' && c !== 'title')
    ? { hiddenColumns: raw.hiddenColumns.filter((c: unknown): c is string => typeof c === 'string' && c !== 'title') }
    : {}),
  ...(typeof raw.sortBy === 'string' && (SORT_KEYS.includes(raw.sortBy as TaskSortKey) || raw.sortBy.startsWith(FIELD_GROUP))
    ? { sortBy: raw.sortBy as TaskSortKey, ...(raw.sortDesc === true ? { sortDesc: true } : {}) }
    : {}),
  ...(raw.viewMode === 'gantt' || raw.viewMode === 'work' ? { viewMode: raw.viewMode as 'gantt' | 'work' } : {}),
  ...(raw.holidayCountry === 'us' || raw.holidayCountry === 'uk' || raw.holidayCountry === 'none' ? { holidayCountry: raw.holidayCountry as HolidayCountry } : {}),
  ...(normalizeCalendar(raw.calendar).length ? { calendar: normalizeCalendar(raw.calendar) } : {}),
  ...(Array.isArray(raw.workGroups) && raw.workGroups.some((g: unknown) => typeof g === 'string')
    ? { workGroups: [...new Set(raw.workGroups.filter((g: unknown): g is string => typeof g === 'string' && (['who', 'task', 'month', 'day'].includes(g) || g.startsWith(FIELD_GROUP))))].slice(0, 8) }
    : {}),
  ...(raw.ganttScale === 'week' || raw.ganttScale === 'month' ? { ganttScale: raw.ganttScale as GanttScale } : {}),
  ...(raw.styles ? { styles: raw.styles } : {}),
  ...(raw.docs ? { docs: raw.docs } : {}),
})

// The fields the people of the project defined: each has a name and its values, once each.
export function normalizeTaskFields(raw: unknown): TaskField[] {
  const seen = new Set<string>()
  return (Array.isArray(raw) ? raw : [])
    .map((f: Partial<TaskField>): TaskField => {
      const options = (Array.isArray(f?.options) ? f.options : [])
        .map((o) => String(o).trim().slice(0, 40))
        .filter((o, i, a) => o && a.indexOf(o) === i)
        .slice(0, MAX_OPTIONS)
      const d = typeof f?.default === 'string' ? f.default.trim() : ''
      return {
        id: typeof f?.id === 'string' && f.id ? f.id : uid(),
        name: String(f?.name ?? '')
          .trim()
          .slice(0, 40),
        options,
        ...(d && options.includes(d) ? { default: d } : {}),
      }
    })
    .filter((f) => f.name && (seen.has(f.id) ? false : (seen.add(f.id), true)))
    .slice(0, MAX_FIELDS)
}

// The values a new task of the project starts with: the default of each field that has one.
export const defaultFields = (p: Pick<Project, 'taskFields'>): Record<string, string> => Object.fromEntries((p.taskFields ?? []).filter((f) => f.default).map((f) => [f.id, f.default as string]))

// The choices as typed in a text box, one a line: trimmed, no blank lines, no repeats.
export const parseOptions = (text: string): string[] =>
  text
    .split(/\r?\n/)
    .map((l) => l.trim().slice(0, 40))
    .filter((l, i, a) => l && a.indexOf(l) === i)
    .slice(0, MAX_OPTIONS)

// Which choices were renamed when the list went from `before` to `after`: what lies between the lines that did not change, when the same number of lines is
// there on both sides, is the same choice renamed; a choice that is gone is cleared (renamed to nothing).
export function optionRenames(before: string[], after: string[]): { from: string; to: string }[] {
  let a = 0
  while (a < before.length && a < after.length && before[a] === after[a]) a++
  let b = 0
  while (b < before.length - a && b < after.length - a && before[before.length - 1 - b] === after[after.length - 1 - b]) b++
  const old = before.slice(a, before.length - b)
  const now = after.slice(a, after.length - b)
  return old.map((from, i) => ({ from, to: old.length === now.length ? now[i] : '' })).filter((r) => r.from !== r.to)
}

// What editing the fields does to the tasks: a value renamed follows its option; a value or field that is gone is cleared from the tasks.
export function withFieldsEdited(p: Project, fn: (fields: TaskField[]) => TaskField[], renames: { field: string; from: string; to: string }[] = []): Project {
  // The default follows its choice when that is renamed, and is gone with it.
  const fields = fn(p.taskFields ?? []).map((f) => {
    if (f.default === undefined) return f
    const to = renames.find((r) => r.field === f.id && r.from === f.default)?.to ?? f.default
    const { default: _d, ...rest } = f
    return to && f.options.includes(to) ? { ...rest, default: to } : rest
  })
  const alive = new Map(fields.map((f) => [f.id, f]))
  const tasks = (p.tasks ?? []).map((t) => {
    let changed = false
    const next: Record<string, string> = {}
    for (const [id, v] of Object.entries(t.fields ?? {})) {
      const f = alive.get(id)
      if (!f) {
        changed = true
        continue
      }
      const to = renames.find((r) => r.field === id && r.from === v)?.to
      if (to !== undefined) {
        changed = true
        if (to) next[id] = to
        continue
      }
      next[id] = v
    }
    return changed ? { ...t, fields: next } : t
  })
  const out = { ...p, taskFields: fields } as Project
  if (!fields.length) delete out.taskFields
  if (p.tasks) out.tasks = tasks
  return out
}

// Makes the tasks and their fields of a project whole (a value of a field that is gone is dropped), and keeps one task list diagram (the first) when a file has more.
export function normalizeTasksOfProject(p: Project): Project {
  let out = p
  if (p.taskFields !== undefined) {
    const fields = normalizeTaskFields(p.taskFields)
    if (fields.length) out = { ...out, taskFields: fields }
    else {
      const { taskFields: _drop, ...rest } = out
      out = rest as Project
    }
  }
  if (p.tasks !== undefined) {
    const seen = new Set<string>()
    const tasks = (Array.isArray(p.tasks) ? p.tasks : [])
      .map((t) => normalizeTask(t))
      .map((t) => ({ ...t, fields: Object.fromEntries(Object.entries(t.fields).filter(([id]) => out.taskFields?.some((f) => f.id === id))) }))
      .filter((t) => (seen.has(t.id) ? false : (seen.add(t.id), true)))
    if (tasks.length) out = { ...out, tasks }
    else {
      const { tasks: _drop, ...rest } = out
      out = rest as Project
    }
  }
  const lists = out.diagrams.filter((d) => d.type === 'tasklist')
  if (lists.length > 1) out = { ...out, diagrams: out.diagrams.filter((d) => d.type !== 'tasklist' || d.id === lists[0].id) }
  return out
}

// The columns of the table of tasks, in the order shown: the title is fixed, the rest can be hidden. A task field's column is `field:<id>`.
export const columnsOf = (fields: TaskField[]): { id: string; label: string; fixed?: boolean }[] => [
  { id: 'status', label: tr('状態') },
  { id: 'title', label: tr('件名'), fixed: true },
  { id: 'prio', label: tr('優先度') },
  ...fields.map((f) => ({ id: `${FIELD_GROUP}${f.id}`, label: f.name })),
  { id: 'who', label: tr('担当者') },
  { id: 'start', label: tr('予定開始日') },
  { id: 'hours', label: tr('工数') },
  { id: 'progress', label: tr('進捗率') },
  { id: 'from', label: tr('作成元') },
]

// The unit of the effort: a person-hour, a person-day (8 hours) or a person-month (20 days). The tasks keep hours; the unit is how they are shown and typed.
export const HOURS_UNITS: HoursUnit[] = ['h', 'd', 'm']
export const DEFAULT_HOURS_PER_DAY = 8
export const DAYS_PER_MONTH = 20
// The hours in one of the unit, when a day is `perDay` hours.
export const hoursPer = (u: HoursUnit, perDay = DEFAULT_HOURS_PER_DAY): number => ({ h: 1, d: perDay, m: perDay * DAYS_PER_MONTH })[u]
export const hoursUnitLabel = (u: HoursUnit) => ({ h: tr('人時'), d: tr('人日'), m: tr('人月') })[u]
export const hoursUnitOf = (p: Pick<Project, 'diagrams'>): HoursUnit => {
  const d = p.diagrams.find((x) => x.type === 'tasklist')
  return d?.type === 'tasklist' && d.hoursUnit && HOURS_UNITS.includes(d.hoursUnit) ? d.hoursUnit : 'h'
}
const round = (n: number, digits: number) => Math.round(n * 10 ** digits) / 10 ** digits
const perDayOk = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 1 && n <= 24
export const hoursPerDayOf = (p: Pick<Project, 'diagrams'>): number => {
  const d = p.diagrams.find((x) => x.type === 'tasklist')
  return d?.type === 'tasklist' && perDayOk(d.hoursPerDay) ? d.hoursPerDay : DEFAULT_HOURS_PER_DAY
}
// "3.5人時": the hours in a unit, with its name.
export const formatHours = (h: number, u: HoursUnit = 'h', perDay = DEFAULT_HOURS_PER_DAY) => `${round(h / hoursPer(u, perDay), 2)}${hoursUnitLabel(u)}`
// The number to show in a box for the hours, and the hours for the number typed there.
export const hoursToUnit = (h: number, u: HoursUnit, perDay = DEFAULT_HOURS_PER_DAY) => round(h / hoursPer(u, perDay), 3)
export const hoursFromUnit = (v: number, u: HoursUnit, perDay = DEFAULT_HOURS_PER_DAY) => round(v * hoursPer(u, perDay), 2)
