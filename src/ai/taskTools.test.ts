import { describe, expect, it } from 'vitest'
import { newProject } from '../project'
import { newTask } from '../tasks/model'
import { runTool, TOOLS } from './tools'
import type { Project } from '../types'

// A project with an ER diagram (table "orders"), the task fields 工程 (設計 / 製造, default 設計) and バージョン.
const base = (): Project => {
  let p = newProject('P')
  p = runTool(p, 'create_diagram', { type: 'er', name: 'ER図' }).project
  p = runTool(p, 'er_apply', { diagram: 'ER図', tables: [{ name: '注文', physical: 'orders', columns: [{ physical: 'id', type: 'BIGINT', pk: true }] }] }).project
  return {
    ...p,
    taskFields: [
      { id: 'f1', name: '工程', options: ['設計', '製造'], default: '設計' },
      { id: 'f2', name: 'バージョン', options: ['1.0', '1.1'] },
    ],
  }
}
const plan = (p: Project, input: Record<string, unknown>) => runTool(p, 'plan_tasks', input)

describe('list_tasks and plan_tasks', () => {
  it('are among the tools', () => {
    const names = TOOLS.map((t) => t.name)
    expect(names).toContain('list_tasks')
    expect(names).toContain('plan_tasks')
  })

  it('adds tasks marked as made by the AI, pointing to the object, with the default and given field values', () => {
    const r = plan(base(), { tasks: [{ title: 'ordersの実装', diagram: 'ER図', object: 'orders', priority: 'high', hours: 4, fields: { バージョン: '1.1' } }] })
    expect(r.isError).toBeFalsy()
    const t = r.project.tasks![0]
    expect(t.ai).toBe(true)
    expect(t.origin?.objectName).toBe('orders')
    expect(t.priority).toBe('high')
    expect(t.hours).toBe(4)
    expect(t.fields).toEqual({ f1: '設計', f2: '1.1' })
    expect(r.project.diagrams.some((d) => d.type === 'tasklist')).toBe(true)
  })

  it('lists them back with field names, origin and the mark', () => {
    const p = plan(base(), { tasks: [{ title: 'a', diagram: 'ER図', object: 'orders' }] }).project
    const out = JSON.parse(runTool(p, 'list_tasks', {}).output)
    expect(out.count).toBe(1)
    expect(out.tasks[0]).toMatchObject({ title: 'a', ai: true, from: { diagram: 'ER図', object: 'orders' }, fields: { 工程: '設計' } })
    expect(out.fields.map((f: { name: string }) => f.name)).toEqual(['工程', 'バージョン'])
    expect(out.hoursPerDay).toBe(8)
  })

  it('changes nothing and lists every problem when anything is wrong', () => {
    const p = base()
    const r = plan(p, {
      tasks: [
        { title: 'ok' },
        { title: 'x', fields: { 工程: '無い' } },
        { title: 'y', fields: { 不明: 'a' } },
        { title: 'z', priority: 'max' },
        { title: 'w', start: '2026/1/1' },
        { title: 'v', diagram: 'nope' },
        { title: 'u', diagram: 'ER図', object: 'nope' },
        { note: 'no title' },
      ],
    })
    expect(r.isError).toBe(true)
    expect(r.project).toBe(p)
    for (const word of ['not a choice', 'no task field named', 'priority must', 'start must', 'no diagram', 'no object named', 'title is required']) expect(r.output).toContain(word)
  })

  it('does not add the same task from the same object twice', () => {
    const once = plan(base(), { tasks: [{ title: 'ordersの実装', diagram: 'ER図', object: 'orders' }] }).project
    const twice = plan(once, {
      tasks: [
        { title: 'ORDERSの実装', diagram: 'ER図', object: 'orders' },
        { title: '別の仕事', diagram: 'ER図', object: 'orders' },
      ],
    })
    expect(twice.project.tasks).toHaveLength(2)
    expect(twice.output).toContain('skipped 1')
  })

  it('updates a task by id, only what is given, and keeps the rest', () => {
    const p = plan(base(), { tasks: [{ title: 'a', hours: 3, fields: { バージョン: '1.0' } }] }).project
    const id = p.tasks![0].id
    const r = plan(p, { tasks: [{ id, status: 'doing', progress: 42, fields: { バージョン: '' } }] })
    const t = r.project.tasks![0]
    expect([t.title, t.hours, t.status, t.progress, t.ai]).toEqual(['a', 3, 'doing', 40, true])
    expect(t.fields).toEqual({ f1: '設計' })
    expect(plan(p, { tasks: [{ id: 'nope', status: 'done' }] }).isError).toBe(true)
  })

  it('removes only the tasks the AI made', () => {
    const mine = newTask({ title: '人が作った' })
    const p0 = { ...base(), tasks: [mine] }
    const p = plan(p0, { tasks: [{ title: 'AIの' }] }).project
    const ai = p.tasks!.find((t) => t.ai)!
    expect(plan(p, { remove: [mine.id] }).isError).toBe(true)
    const r = plan(p, { remove: [ai.id] })
    expect(r.isError).toBeFalsy()
    expect(r.project.tasks!.map((t) => t.title)).toEqual(['人が作った'])
  })

  it('refuses an empty call and too many tasks', () => {
    expect(plan(base(), {}).isError).toBe(true)
    expect(plan(base(), { tasks: Array.from({ length: 101 }, (_, i) => ({ title: `t${i}` })) }).isError).toBe(true)
    const many = plan(base(), { tasks: Array.from({ length: 100 }, (_, i) => ({ title: `t${i}` })) })
    expect(many.project.tasks).toHaveLength(100)
  })

  it('keeps the mark through saving and opening', async () => {
    const { migrate } = await import('../project')
    const p = plan(base(), { tasks: [{ title: 'a' }] }).project
    expect(migrate(JSON.parse(JSON.stringify(p))).tasks![0].ai).toBe(true)
  })
})
