import { describe, expect, it } from 'vitest'
import { runTool } from '../ai/tools'
import { newProject } from '../project'
import { newTask, normalizeTask } from './model'
import { draggedSpan, firstPeriod, newPeriod, nextPeriod, periodsOf, withPeriods, withPeriodSet, workDaysIn } from './periods'
import { applyBulk } from './tasks'

const two = () => withPeriods(newTask({ title: 'a', hours: 16 }), [newPeriod({ id: 'p1', start: '2026-12-14', end: '2026-12-16' }), newPeriod({ id: 'p2', start: '2026-12-07', end: '2026-12-08' })])

describe('planned periods of a task', () => {
  it('keeps the periods in order, the start is the earliest, and the effort stays one figure', () => {
    const t = two()
    expect(periodsOf(t).map((p) => p.id)).toEqual(['p2', 'p1'])
    expect(t.start).toBe('2026-12-07')
    expect(t.hours).toBe(16)
  })

  it('leaves the start as it is when the last period is taken away', () => {
    const t = withPeriods(two(), [])
    expect(t.periods).toBeUndefined()
    expect(t.start).toBe('2026-12-07')
  })

  it('makes the first period from the start and the effort, and the next one the day after the last', () => {
    // Monday, 16 hours: two working days
    const p = firstPeriod(newTask({ start: '2026-12-07', hours: 16 }), '2026-12-01', 8)
    expect([p.start, p.end]).toEqual(['2026-12-07', '2026-12-08'])
    const none = firstPeriod(newTask(), '2026-12-01', 8)
    expect([none.start, none.end]).toEqual(['2026-12-01', '2026-12-01'])
    const n = nextPeriod([newPeriod({ start: '2026-12-07', end: '2026-12-08' })], '2026-12-01')
    expect([n.start, n.end]).toEqual(['2026-12-09', '2026-12-09'])
    expect(nextPeriod([], '2026-12-01').start).toBe('2026-12-01')
  })

  it('reads periods when a task is opened: both dates are needed, a reversed one is turned round, the start follows', () => {
    const t = normalizeTask({
      title: 'x',
      start: '2030-01-01',
      periods: [{ id: 'a', start: '2026-12-14', end: '2026-12-10' }, { start: '2026-12-01', end: '' }, { start: 'bad', end: '2026-12-02' }, null] as never,
    })
    expect(periodsOf(t).map((p) => [p.start, p.end])).toEqual([['2026-12-10', '2026-12-14']])
    expect(t.start).toBe('2026-12-10')
    expect(normalizeTask({ title: 'y', start: '2026-12-02', periods: [] }).periods).toBeUndefined()
    expect(normalizeTask({ title: 'y', start: '2026-12-02', periods: [] }).start).toBe('2026-12-02')
  })

  it('a bulk edit of the start makes the task one stretch again; other items keep the periods', () => {
    expect(applyBulk(two(), { start: '2026-12-30' }).periods).toBeUndefined()
    expect(applyBulk(two(), { hours: 3 }).periods).toHaveLength(2)
    expect(applyBulk(two(), { status: 'doing' }).periods).toHaveLength(2)
  })

  it('plan_tasks by the AI: a new start replaces the periods, other changes keep them', () => {
    const p0 = { ...newProject('P'), tasks: [two()] }
    const id = p0.tasks![0].id
    expect(runTool(p0, 'plan_tasks', { tasks: [{ id, status: 'doing', hours: 10 }] }).project.tasks![0].periods).toHaveLength(2)
    const changed = runTool(p0, 'plan_tasks', { tasks: [{ id, start: '2026-12-30' }] }).project.tasks![0]
    expect(changed.periods).toBeUndefined()
    expect(changed.start).toBe('2026-12-30')
  })

  const none = () => false
  it('drags a bar: the whole period moves, or one end; the end never goes before the start', () => {
    expect(draggedSpan(10, 12, 'move', 3, none)).toEqual({ start: 13, end: 15 })
    expect(draggedSpan(10, 12, 'move', -2, none)).toEqual({ start: 8, end: 10 })
    expect(draggedSpan(10, 12, 'start', -2, none)).toEqual({ start: 8, end: 12 })
    expect(draggedSpan(10, 12, 'start', 5, none)).toEqual({ start: 12, end: 12 })
    expect(draggedSpan(10, 12, 'end', 4, none)).toEqual({ start: 10, end: 16 })
    expect(draggedSpan(10, 12, 'end', -5, none)).toEqual({ start: 10, end: 10 })
  })

  it('keeps the working days of a bar: a holiday inside it makes it longer, an end rests on a working day', () => {
    // day 11 is a Monday (weekdayOf), days 16 and 17 are the weekend
    const off = (d: number) => d === 16 || d === 17 || d === 23 || d === 24
    expect(draggedSpan(11, 12, 'move', 3, off)).toEqual({ start: 14, end: 15 })
    expect(draggedSpan(11, 12, 'move', 4, off)).toEqual({ start: 15, end: 18 })
    // a start on a day off goes to the next working day
    expect(draggedSpan(11, 12, 'move', 5, off)).toEqual({ start: 18, end: 19 })
    expect(draggedSpan(14, 15, 'end', 2, off)).toEqual({ start: 14, end: 18 })
    expect(draggedSpan(14, 15, 'start', -1, off)).toEqual({ start: 13, end: 15 })
    expect(workDaysIn(15, 18, off)).toBe(2)
  })

  it('sets the period of a bar; a task without periods gets its first one; the start follows', () => {
    const t = two()
    const moved = withPeriodSet(t, 'p1', '2026-12-01', '2026-12-02')
    expect(periodsOf(moved).map((p) => [p.id, p.start, p.end])).toEqual([
      ['p1', '2026-12-01', '2026-12-02'],
      ['p2', '2026-12-07', '2026-12-08'],
    ])
    expect(moved.start).toBe('2026-12-01')
    // the bar of a task without periods is given as the id of the task
    const plain = newTask({ start: '2026-12-07', hours: 16 })
    const first = withPeriodSet(plain, plain.id, '2026-12-10', '2026-12-11')
    expect(periodsOf(first).map((p) => [p.start, p.end])).toEqual([['2026-12-10', '2026-12-11']])
    expect([first.start, first.hours]).toEqual(['2026-12-10', 16])
  })
})
