import { describe, expect, it } from 'vitest'
import { migrate, newProject } from '../project'
import { normalizeTask, newTask } from './model'
import { taskStats } from './tasks'
import { actualOf, flattenWork, groupWork, newWork, summarizeWork, withWorks, workGroupKeys, workMonths } from './work'

const task = (title: string, assignee: string, hours: number | null, works: [string, number, string?][]) =>
  newTask({ title, assignee, hours, works: works.map(([date, h, who]) => newWork({ date, hours: h, who: who ?? '' })) })

describe('actual effort of tasks', () => {
  it('adds the entries up, and drops the key when none is left', () => {
    const t = task('a', '', 8, [
      ['2026-12-01', 2],
      ['2026-12-02', 1.5],
    ])
    expect(actualOf(t)).toBe(3.5)
    expect('works' in withWorks(t, [])).toBe(false)
    expect(actualOf(newTask())).toBe(0)
  })

  it('keeps good entries and drops bad ones when a task is read', () => {
    const t = normalizeTask({
      title: 'x',
      works: [{ id: 'w1', date: '2026-12-01', hours: 2.456, who: 'A', note: 'n' }, { date: 'bad', hours: 1 }, { date: '2026-12-02', hours: -1 }, { date: '2026-12-02', hours: 'x' }, null] as never,
    })
    expect(t.works).toEqual([{ id: 'w1', date: '2026-12-01', hours: 2.46, who: 'A', note: 'n' }])
    expect(normalizeTask({ title: 'y', works: [] }).works).toBeUndefined()
  })

  it('survives saving and opening a project', () => {
    const p = { ...newProject('P'), tasks: [task('a', '', 8, [['2026-12-01', 2]])] }
    expect(actualOf(migrate(JSON.parse(JSON.stringify(p))).tasks![0])).toBe(2)
  })

  it('adds up by task, person, day and month, for a month or all of it', () => {
    const a = task('A', 'ann', 8, [
      ['2026-11-30', 1],
      ['2026-12-01', 3, 'bob'],
    ])
    const b = task('B', 'ann', null, [['2026-12-01', 2]])
    const c = task('C', 'ann', 4, [])
    const all = [a, b, c]
    const byTask = summarizeWork(all, 'task')
    expect(byTask.rows.map((r) => [r.label, r.actual, r.plan])).toEqual([
      ['A', 4, 8],
      ['B', 2, 0],
    ])
    expect(byTask.total).toBe(6)
    // a person is who did it; the assignee when the entry has none
    expect(summarizeWork(all, 'who').rows.map((r) => [r.label, r.actual])).toEqual([
      ['ann', 3],
      ['bob', 3],
    ])
    expect(summarizeWork(all, 'day').rows.map((r) => [r.key, r.actual])).toEqual([
      ['2026-11-30', 1],
      ['2026-12-01', 5],
    ])
    expect(summarizeWork(all, 'month').rows.map((r) => [r.key, r.actual])).toEqual([
      ['2026-11', 1],
      ['2026-12', 5],
    ])
    const dec = summarizeWork(all, 'task', '2026-12')
    expect(dec.total).toBe(5)
    expect(dec.rows.find((r) => r.label === 'A')!.actual).toBe(3)
    expect(workMonths(all)).toEqual(['2026-12', '2026-11'])
  })

  it('groups the work in the levels chosen, in their order: a task field, then the person', () => {
    const f = { id: 'f1', name: '工程', options: ['設計', '製造'] }
    const t = (title: string, phase: string, hours: number | null, works: [string, number, string?][]) => ({ ...task(title, 'ann', hours, works), fields: { f1: phase } })
    const all = [
      t('A', '設計', 8, [
        ['2026-12-01', 3],
        ['2026-12-02', 1, 'bob'],
      ]),
      t('B', '製造', 4, [['2026-12-01', 2, 'bob']]),
      t('C', '', null, [['2026-12-03', 1]]),
    ]
    expect(workGroupKeys([f])).toEqual(['who', 'field:f1', 'task', 'month', 'day'])
    const g = groupWork(all, ['field:f1', 'who'])
    expect(g.total).toBe(7)
    expect(g.plan).toBe(12)
    expect(g.rows.map((r) => [r.label, r.actual, r.plan, r.children.map((c) => [c.label, c.actual])])).toEqual([
      [
        '設計',
        4,
        8,
        [
          ['ann', 3],
          ['bob', 1],
        ],
      ],
      ['製造', 2, 4, [['bob', 2]]],
      ['', 1, 0, [['ann', 1]]],
    ])
    // the other order, and the table order
    const h = groupWork(all, ['who', 'field:f1'])
    expect(h.rows.map((r) => [r.label, r.actual])).toEqual([
      ['ann', 4],
      ['bob', 3],
    ])
    expect(flattenWork(h.rows).map((r) => r.level)).toEqual([0, 1, 1, 0, 1, 1])
    // no level: the tasks; a month narrows it
    expect(groupWork(all, []).rows.map((r) => r.label)).toEqual(['A', 'B', 'C'])
    expect(groupWork(all, ['task'], '2026-12').total).toBe(7)
    expect(groupWork(all, ['task'], '2026-11').rows).toEqual([])
  })

  it('shows the total in the figures only when there is some', () => {
    expect(taskStats([task('a', '', 8, [])]).some((s) => s.label.includes('実績'))).toBe(false)
    expect(taskStats([task('a', '', 8, [['2026-12-01', 2]])]).find((s) => s.label.includes('実績'))?.value).toContain('2')
  })
})
