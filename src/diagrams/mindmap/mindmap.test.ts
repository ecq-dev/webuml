import { describe, expect, it } from 'vitest'
import { newProject } from '../../project'
import type { MindmapDiagram } from '../../types'
import { toMindmapMarkdown, toMindmapMermaid } from './export'
import { fadeOf, hiddenIds, isAncestor, standing, WEEK, withDone, withProgress, newBranch, newMindmapDiagram, newRelation, newTopic, normalizeMindmapDiagram, rootsOf, childrenOf } from './model'

const sample = (): MindmapDiagram => {
  const a = { ...newTopic(1, 0, 0), text: 'Plan' }
  const b = { ...newTopic(2, 200, 0), text: 'Goal' }
  const c = { ...newTopic(3, 200, 60), text: 'Risk' }
  const e = { ...newTopic(4, 400, 0), text: 'Sales' }
  return { ...newMindmapDiagram('D'), topics: [a, b, c, e], branches: [newBranch(a.id, b.id), newBranch(a.id, c.id), newBranch(b.id, e.id)] }
}

describe('mind map', () => {
  it('exports a Mermaid mindmap with the centre as root', () => {
    expect(toMindmapMermaid(newProject('P'), sample())).toBe('mindmap\n  root((Plan))\n    Goal\n      Sales\n    Risk')
  })
  it('exports an outline', () => {
    expect(toMindmapMarkdown(newProject('P'), sample())).toBe('# D\n\n- Plan\n  - Goal\n    - Sales\n  - Risk')
  })
  it('hangs several centres under the diagram name', () => {
    const d = {
      ...newMindmapDiagram('Map'),
      topics: [
        { ...newTopic(1, 0, 0), text: 'A' },
        { ...newTopic(2, 0, 50), text: 'B' },
      ],
    }
    expect(toMindmapMermaid(newProject('P'), d)).toBe('mindmap\n  root((Map))\n    A\n    B')
  })
  it('finds ancestors', () => {
    const d = sample()
    expect(isAncestor(d.branches, d.topics[0].id, d.topics[3].id)).toBe(true)
    expect(isAncestor(d.branches, d.topics[3].id, d.topics[0].id)).toBe(false)
  })
  it('drops a second parent or a loop of a hand-written file', () => {
    const d = normalizeMindmapDiagram(
      {
        topics: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
        branches: [
          { from: 'a', to: 'b' },
          { from: 'c', to: 'b' },
          { from: 'b', to: 'a' },
          { from: 'x', to: 'a' },
        ],
      },
      { id: 'x', name: 'D' },
    )
    expect(d.branches.map((b) => `${b.from}>${b.to}`)).toEqual(['a>b'])
    expect(d.topics[0]).toMatchObject({ text: '' })
  })
})

describe('topic details', () => {
  const now = new Date('2026-11-04T10:00:00')
  it('flags a topic that starts today green and one past its finish orange', () => {
    expect(standing({ start: '2026-11-04', end: '', done: false }, now)).toBe('today')
    expect(standing({ start: '', end: '2026-11-03', done: false }, now)).toBe('late')
    expect(standing({ start: '', end: '2026-11-04T09:00', done: false }, now)).toBe('late')
  })
  it('lets a date with no time run to the end of the day, and leaves a done or unplanned topic alone', () => {
    expect(standing({ start: '', end: '2026-11-04', done: false }, now)).toBeUndefined()
    expect(standing({ start: '2026-11-04', end: '2026-11-01', done: true }, now)).toBe('done')
    expect(standing({ start: '', end: '', done: false }, now)).toBeUndefined()
  })
  it('puts the plan and a check into the outline, and drops a malformed date from a stored file', () => {
    const d = sample()
    d.topics[1] = { ...d.topics[1], done: true, start: '2026-11-04', end: '2026-11-10T17:00', memo: 'ok' }
    expect(toMindmapMarkdown(newProject('P'), d)).toContain('- [x] Goal (2026-11-04 〜 2026-11-10 17:00) — ok')
    const n = normalizeMindmapDiagram({ topics: [{ id: 'a', start: '11/4', end: '2026-11-04' }] }, { id: 'x', name: 'D' })
    expect(n.topics[0]).toMatchObject({ start: '', end: '2026-11-04', done: false, memo: '' })
  })
})

describe('finished topics', () => {
  const now = 100 * WEEK
  const done = (t: ReturnType<typeof newTopic>, ago: number) => ({ ...t, done: true, doneAt: now - ago })
  it('fades over a week', () => {
    expect(fadeOf({ done: true, doneAt: now }, now)).toBe(0)
    expect(fadeOf({ done: true, doneAt: now - WEEK / 2 }, now)).toBeCloseTo(0.5)
    expect(fadeOf({ done: true, doneAt: now - 3 * WEEK }, now)).toBe(1)
    expect(fadeOf({ done: false, doneAt: 0 }, now)).toBe(0)
  })
  it('hides a topic a week after it was finished, but not one that still has open topics below it', () => {
    const a = done(newTopic(1, 0, 0), 2 * WEEK)
    const b = done(newTopic(2, 0, 0), 2 * WEEK)
    const c = newTopic(3, 0, 0)
    const e = done(newTopic(4, 0, 0), WEEK / 2)
    expect(hiddenIds([a, b], [newBranch(a.id, b.id)], now)).toEqual(new Set([a.id, b.id]))
    expect(hiddenIds([a, c], [newBranch(a.id, c.id)], now).size).toBe(0)
    expect(hiddenIds([e], [], now).size).toBe(0)
  })
  it('keeps when a stored topic was finished, and none for an unfinished one', () => {
    const n = normalizeMindmapDiagram(
      {
        topics: [
          { id: 'a', done: true, doneAt: 5 },
          { id: 'b', doneAt: 5 },
        ],
      },
      { id: 'x', name: 'D' },
    )
    expect(n.topics.map((t) => t.doneAt)).toEqual([5, 0])
  })
})

describe('progress', () => {
  it('finishes at 100 and reopens when taken back', () => {
    const t = newTopic(1, 0, 0)
    expect(withProgress(t, 60, 5)).toEqual({ progress: 60, done: false, doneAt: 0 })
    const f = { ...t, ...withProgress(t, 100, 5) }
    expect(f).toMatchObject({ progress: 100, done: true, doneAt: 5 })
    expect(withProgress(f, 100, 9).doneAt).toBe(5)
    expect(withProgress(f, 80, 9)).toEqual({ progress: 80, done: false, doneAt: 0 })
    expect(withDone(f, false)).toEqual({ progress: 0, done: false, doneAt: 0 })
    expect(withDone(t, true, 7)).toEqual({ progress: 100, done: true, doneAt: 7 })
  })
  it('reads a stored topic: done means 100, a bad value means 0', () => {
    const n = normalizeMindmapDiagram(
      {
        topics: [
          { id: 'a', done: true },
          { id: 'b', progress: 'x' },
          { id: 'c', progress: 140 },
        ],
      },
      { id: 'x', name: 'D' },
    )
    expect(n.topics.map((t) => t.progress)).toEqual([100, 0, 99])
  })
  it('a relation line joins topics without changing the tree', () => {
    const d = sample()
    const [a, b, c, e] = d.topics
    const withRel = { ...d, branches: [...d.branches, newRelation(c.id, e.id), newRelation(e.id, a.id)] }
    expect(rootsOf(withRel).map((t) => t.text)).toEqual(['Plan'])
    expect(childrenOf(withRel, c.id)).toEqual([])
    expect(isAncestor(withRel.branches, e.id, a.id)).toBe(false)
    expect(toMindmapMarkdown(newProject('P'), withRel)).toEqual(toMindmapMarkdown(newProject('P'), d))
    expect(hiddenIds(withRel.topics, withRel.branches).size).toBe(0)
    expect(b.id).toBeTruthy()
  })
  it('keeps relation lines when reading, once per pair, never to itself', () => {
    const topics = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    const n = normalizeMindmapDiagram(
      {
        topics,
        branches: [
          { id: '1', from: 'a', to: 'b' },
          { id: '2', from: 'a', to: 'c' },
          { id: '3', from: 'b', to: 'c', rel: true },
          { id: '4', from: 'c', to: 'b', rel: true },
          { id: '5', from: 'a', to: 'a', rel: true },
          { id: '6', from: 'b', to: 'c' },
        ],
      },
      { id: 'x', name: 'D' },
    )
    expect(n.branches.map((b) => b.id)).toEqual(['1', '2', '3'])
    expect(n.branches[2].rel).toBe(true)
  })
})
