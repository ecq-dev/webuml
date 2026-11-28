import { describe, expect, it } from 'vitest'
import { newProject, normalizeDiagram } from '../../project'
import type { ActivityDiagram } from '../../types'
import { toActivityMarkdown, toActivityMermaid } from './export'
import { laneOf, snapLane, newActivityDiagram, newActivityNode, newFlow, newLane, normalizeActivityDiagram } from './model'

const sample = (): ActivityDiagram => {
  const [start, ask, yes, end] = [
    newActivityNode(1, 'start', 0, 0),
    { ...newActivityNode(1, 'decision', 0, 0), label: 'in stock?' },
    { ...newActivityNode(1, 'action', 0, 0), label: 'Ship' },
    newActivityNode(1, 'end', 0, 0),
  ]
  return { ...newActivityDiagram('D'), nodes: [start, ask, yes, end], flows: [newFlow(start.id, ask.id), newFlow(ask.id, yes.id, 'yes'), newFlow(yes.id, end.id)] }
}

describe('activity diagram', () => {
  it('exports a Mermaid flowchart with every node and flow', () => {
    const out = toActivityMermaid(newProject('P'), sample())
    expect(out.split('\n')[0]).toBe('flowchart TD')
    expect(out).toContain('n2{"in stock?"}')
    expect(out).toContain('n3["Ship"]')
    expect(out).toContain('n2 -->|"yes"| n3')
    expect(out).toContain('n1 --> n2')
  })
  it('lists each node with where it leads', () => {
    const out = toActivityMarkdown(newProject('P'), sample())
    expect(out).toContain('[yes] Ship')
  })
  it('fills in missing fields and drops an unknown kind of a hand-written file', () => {
    const d = normalizeActivityDiagram({ nodes: [{ id: 'a', kind: 'weird' }], flows: [{ from: 'a', to: 'a' }] }, { id: 'x', name: 'D' })
    expect(d.nodes[0]).toMatchObject({ kind: 'action', label: '', vertical: false })
    expect(d.flows[0]).toMatchObject({ guard: '' })
  })
  it('puts a node in the swimlane that holds it, and exports the lanes as subgraphs', () => {
    const d = sample()
    const a = newLane([], { x: 0, y: 0 })
    const b = newLane([a], { x: 0, y: 0 })
    expect(b.x).toBe(a.x + a.w)
    d.lanes = [a, b]
    d.nodes[2].x = b.x + 20
    d.nodes[2].y = 40
    expect(laneOf(d.lanes, d.nodes[2], { width: 140, height: 44 })?.id).toBe(b.id)
    const out = toActivityMermaid(newProject('P'), d)
    expect(out).toContain('subgraph l2')
    expect(out).toMatch(/subgraph l2[^\n]*\n\s+n3\["Ship"\]/)
    expect(toActivityMarkdown(newProject('P'), d)).toContain('| 担当 |')
  })
  it('draws an object node with its state', () => {
    const d = { ...newActivityDiagram('D'), nodes: [{ ...newActivityNode(1, 'object', 0, 0), label: 'Order', stereotype: 'file', state: 'accepted' }] }
    expect(toActivityMermaid(newProject('P'), d)).toContain('n1[/"«file» Order [accepted]"/]')
  })
})

describe('swimlane magnet', () => {
  const a = { ...newLane([], { x: 0, y: 0 }), w: 300 }
  it('puts a lane that comes near another edge to edge, and lines up its top', () => {
    expect(snapLane({ ...a, id: 'b', x: 310, y: 8 }, [a], 'move')).toEqual({ x: 300, y: 0 })
    expect(snapLane({ ...a, id: 'b', x: -290, y: 0 }, [a], 'move')).toEqual({ x: -300, y: 0 })
  })
  it('leaves a lane that is far away', () => {
    expect(snapLane({ ...a, id: 'b', x: 340, y: 60 }, [a], 'move')).toEqual({ x: 340, y: 60 })
  })
  it('brings the right side of a lane being resized onto its neighbour', () => {
    expect(snapLane({ ...a, id: 'b', x: 0, y: 0, w: 290, h: a.h - 5 }, [{ ...a, id: 'c', x: 300 }], 'resize')).toEqual({ w: 300, h: a.h })
  })
})

describe('action and object details', () => {
  it('lists the details in the Markdown only when some node has one', () => {
    const d = sample()
    expect(toActivityMarkdown(newProject('P'), d)).not.toContain('詳細')
    d.nodes[2] = { ...d.nodes[2], detail: '在庫を確認してから出荷' }
    const md = toActivityMarkdown(newProject('P'), d)
    expect(md).toContain('| 次 | 詳細 |')
    expect(md).toContain('在庫を確認してから出荷 |')
  })
  it('reads a stored node: details default to empty; an old background colour becomes a style', () => {
    const d = normalizeDiagram({
      type: 'activity',
      id: 'x',
      name: 'D',
      nodes: [
        { id: 'a', detail: 'x', bgColor: '#e57373' },
        { id: 'b', bgColor: 'red' },
      ],
    }) as ActivityDiagram
    expect(d.nodes[0]).toMatchObject({ detail: 'x' })
    expect(d.nodes[0]).not.toHaveProperty('bgColor')
    expect(d.nodes[1]).toMatchObject({ detail: '' })
    expect(d.styles).toEqual({ a: { fill: '#e57373' } })
  })
  it('turns an ER placement colour into a style', () => {
    const d = normalizeDiagram({ type: 'er', id: 'x', name: 'D', placements: [{ entityId: 'e1', x: 0, y: 0, bgColor: '#6fa8dc' }] })
    expect((d as any).placements[0]).not.toHaveProperty('bgColor')
    expect(d.styles).toEqual({ e1: { fill: '#6fa8dc' } })
  })
})
