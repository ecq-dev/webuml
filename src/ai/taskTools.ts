import { actualOf } from '../tasks/work'
import { DIAGRAM_DOC } from '../docs/docs'
import { elementsOf } from '../diagrams/links'
import { defaultFields, normalizeTask, PRIORITIES, STATUSES } from '../tasks/model'
import { docOfTask, ensureTasklist, originOf, tasksOf, withoutTasks, withTask } from '../tasks/tasks'
import type { Project, Task, TaskPriority, TaskStatus } from '../types'

// The AI's tools for the task list (list_tasks, plan_tasks). A task the AI makes carries the mark `ai`, so that a person can find them in the list and take them out together.
// Pure functions of the project, like the other tools; the dispatch is in tools.ts.

type Input = Record<string, any>
export interface TaskToolResult {
  project: Project
  output: string
  isError?: boolean
}
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const low = (s: string) => s.trim().toLowerCase()
const bad = (project: Project, message: string): TaskToolResult => ({ project, output: message, isError: true })
export const MAX_PLAN = 100
const MAX_LIST = 300

export function listTasks(p: Project): string {
  const fields = p.taskFields ?? []
  const tasks = tasksOf(p)
  const list = tasks.slice(0, MAX_LIST).map((t) => ({
    id: t.id,
    title: t.title,
    note: t.note,
    status: t.status,
    priority: t.priority,
    assignee: t.assignee,
    start: t.start,
    hours: t.hours,
    progress: t.progress,
    fields: Object.fromEntries(Object.entries(t.fields ?? {}).map(([id, v]) => [fields.find((f) => f.id === id)?.name ?? id, v])),
    from: t.origin ? { diagram: t.origin.diagramName, object: t.origin.objectName } : null,
    ai: t.ai === true,
    ...(t.works?.length ? { actualHours: actualOf(t) } : {}),
    ...(docOfTask(p, t.id).trim() ? { markdown: true } : {}),
  }))
  const d = p.diagrams.find((x) => x.type === 'tasklist')
  return JSON.stringify({
    count: tasks.length,
    ...(tasks.length > MAX_LIST ? { shown: MAX_LIST } : {}),
    // hours is in hours; the screen shows them in this unit.
    hoursPerDay: d?.type === 'tasklist' && d.hoursPerDay ? d.hoursPerDay : 8,
    fields: fields.map((f) => ({ name: f.name, options: f.options, default: f.default ?? null })),
    tasks: list,
  })
}

interface Spec {
  index: number
  id: string
  patch: Partial<Task>
  fields: Record<string, string> | undefined
  origin: Task['origin'] | undefined
}

// plan_tasks: add, update and remove tasks in one call. All or nothing: when anything is wrong, nothing is changed and every problem is listed.
export function planTasks(p0: Project, input: Input): TaskToolResult {
  const items: Input[] = Array.isArray(input.tasks) ? input.tasks : []
  const removeIds: string[] = Array.isArray(input.remove) ? input.remove.map(str).filter(Boolean) : []
  if (!items.length && !removeIds.length) return bad(p0, 'tasks (to add or update) or remove (ids of tasks you made) is required')
  if (items.length > MAX_PLAN) return bad(p0, `at most ${MAX_PLAN} tasks in one call: split the plan`)
  const fieldDefs = p0.taskFields ?? []
  const existing = tasksOf(p0)
  const errors: string[] = []
  const at = (i: number, m: string) => errors.push(`tasks[${i}]: ${m}`)

  const findObject = (p: Project, diagramRef: string, objectRef: string): { origin: Task['origin']; error?: string } => {
    const d = p.diagrams.find((x) => x.id === diagramRef) ?? p.diagrams.find((x) => x.name === diagramRef) ?? p.diagrams.find((x) => low(x.name) === low(diagramRef))
    if (!d) return { origin: null, error: `no diagram with this id or name: "${diagramRef}"` }
    if (d.type === 'tasklist') return { origin: null, error: 'the task list cannot be the origin of a task' }
    if (!objectRef) return { origin: originOf(p, d, DIAGRAM_DOC) }
    const hit = elementsOf(d).find((e) => low(e.name) === low(objectRef)) ?? p.entities?.find((e) => low(e.physicalName) === low(objectRef) || low(e.logicalName) === low(objectRef))
    if (!hit) return { origin: null, error: `no object named "${objectRef}" in the diagram "${d.name}" (see project_index)` }
    return { origin: originOf(p, d, hit.id) }
  }

  // Check every item first.
  const specs: Spec[] = []
  items.forEach((raw, i) => {
    const id = str(raw.id)
    const current = id ? existing.find((t) => t.id === id) : undefined
    if (id && !current) return at(i, `no task with id "${id}" (leave id out to add one)`)
    const patch: Partial<Task> = {}
    if (raw.title !== undefined) {
      const title = str(raw.title)
      if (!title) return at(i, 'title must not be empty')
      patch.title = title.slice(0, 300)
    } else if (!current) return at(i, 'title is required for a new task')
    if (raw.note !== undefined) patch.note = String(raw.note).slice(0, 20_000)
    if (raw.status !== undefined) {
      if (!STATUSES.includes(raw.status)) return at(i, `status must be one of ${STATUSES.join(', ')}`)
      patch.status = raw.status as TaskStatus
    }
    if (raw.priority !== undefined) {
      if (raw.priority !== '' && !PRIORITIES.includes(raw.priority)) return at(i, `priority must be one of ${PRIORITIES.join(', ')} (or empty)`)
      patch.priority = raw.priority as TaskPriority | ''
    }
    if (raw.assignee !== undefined) patch.assignee = String(raw.assignee).trim().slice(0, 100)
    if (raw.start !== undefined) {
      if (raw.start !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(String(raw.start))) return at(i, 'start must be YYYY-MM-DD (or empty)')
      patch.start = String(raw.start)
    }
    if (raw.hours !== undefined) {
      if (raw.hours === null) patch.hours = null
      else if (typeof raw.hours !== 'number' || !Number.isFinite(raw.hours) || raw.hours < 0) return at(i, 'hours must be a number of hours (0 or more), or null')
      else patch.hours = Math.round(raw.hours * 100) / 100
    }
    if (raw.progress !== undefined) {
      if (typeof raw.progress !== 'number' || !Number.isFinite(raw.progress) || raw.progress < 0 || raw.progress > 100) return at(i, 'progress must be 0 to 100 (in steps of 5)')
      patch.progress = Math.round(raw.progress / 5) * 5
    }
    let fields: Record<string, string> | undefined
    if (raw.fields !== undefined) {
      if (!raw.fields || typeof raw.fields !== 'object' || Array.isArray(raw.fields)) return at(i, 'fields must be an object of {field name: choice}')
      fields = {}
      for (const [name, value] of Object.entries(raw.fields as Record<string, unknown>)) {
        const def = fieldDefs.find((f) => low(f.name) === low(name))
        if (!def) return at(i, `no task field named "${name}" (defined: ${fieldDefs.map((f) => f.name).join(', ') || 'none'})`)
        const v = str(value)
        if (v && !def.options.includes(v)) return at(i, `"${v}" is not a choice of "${def.name}" (choices: ${def.options.join(', ')})`)
        fields[def.id] = v
      }
    }
    let origin: Task['origin'] | undefined
    if (raw.diagram !== undefined || raw.object !== undefined) {
      if (!str(raw.diagram)) return at(i, 'diagram is needed when object is given')
      const r = findObject(p0, str(raw.diagram), str(raw.object))
      if (r.error) return at(i, r.error)
      origin = r.origin
    }
    specs.push({ index: i, id: current?.id ?? '', patch, fields, origin })
  })
  // Only the tasks the AI made can be removed by it.
  for (const id of removeIds) {
    const t = existing.find((x) => x.id === id)
    if (!t) errors.push(`remove: no task with id "${id}"`)
    else if (!t.ai) errors.push(`remove: "${t.title}" was not made by the AI; only a person can delete it`)
  }
  if (errors.length) return bad(p0, 'Nothing was changed. Fix these and call again:\n' + errors.join('\n'))

  // Then apply.
  let p = ensureTasklist(p0).project
  const added: string[] = []
  const updated: string[] = []
  const skipped: string[] = []
  for (const s of specs) {
    const current = s.id ? tasksOf(p).find((t) => t.id === s.id) : undefined
    const mergeFields = (base: Record<string, string>) => {
      const out = { ...base }
      for (const [id, v] of Object.entries(s.fields ?? {})) {
        if (v) out[id] = v
        else delete out[id]
      }
      return out
    }
    if (current) {
      // A new start replaces the planned periods of the task.
      const keep = s.patch.start === undefined
      p = withTask(
        p,
        normalizeTask({ ...current, ...(keep ? {} : { periods: undefined }), ...s.patch, fields: mergeFields(current.fields ?? {}), ...(s.origin !== undefined ? { origin: s.origin } : {}) }),
      )
      updated.push(current.title)
      continue
    }
    const title = s.patch.title ?? ''
    // The same task again (same title from the same object): not added twice.
    const same = tasksOf(p).find((t) => low(t.title) === low(title) && (t.origin?.diagramId ?? '') === (s.origin?.diagramId ?? '') && (t.origin?.objectId ?? '') === (s.origin?.objectId ?? ''))
    if (same) {
      skipped.push(`${title} (already there: ${same.id})`)
      continue
    }
    const t = normalizeTask({ ...s.patch, fields: mergeFields(defaultFields(p)), origin: s.origin ?? null, ai: true })
    p = withTask(p, t)
    added.push(`${t.id} ${t.title}`)
  }
  if (removeIds.length) p = withoutTasks(p, new Set(removeIds))
  const lines = [`Added ${added.length}, updated ${updated.length}, removed ${removeIds.length}${skipped.length ? `, skipped ${skipped.length}` : ''}.`]
  if (added.length) lines.push('Added (id title):', ...added)
  if (skipped.length) lines.push('Skipped:', ...skipped)
  return { project: p, output: lines.join('\n') }
}
