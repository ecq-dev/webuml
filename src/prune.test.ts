import { describe, expect, it } from 'vitest'
import { pruneOrphans } from './prune'
import type { Project } from './types'

const project = (diagram: Record<string, unknown>) => ({ entities: [{ id: 'e1', columns: [{ id: 'c1' }] }], diagrams: [diagram] }) as unknown as Project

describe('colours and docs of removed objects', () => {
  it('are dropped; those of objects still anywhere in the project are kept', () => {
    const p = project({
      id: 'd',
      nodes: [{ id: 'n1' }],
      notes: [{ id: 'm1' }],
      memberIds: { attributes: ['a1'] },
      styles: { n1: { fill: '#f00' }, gone: { fill: '#0f0' }, c1: { fill: '#00f' }, 'note:m1': { fill: '#0ff' }, 'n1:x': { fill: '#fff' }, a1: { fill: '#111' } },
      docs: { '@diagram': 'd', e1: 'table', old: 'x' },
    })
    const d = pruneOrphans(p).diagrams[0]
    expect(Object.keys(d.styles!)).toEqual(['n1', 'c1', 'note:m1', 'n1:x', 'a1'])
    expect(Object.keys(d.docs!)).toEqual(['@diagram', 'e1'])
  })
  it('leaves the project as it is when nothing is gone, and drops empty maps', () => {
    const p = project({ id: 'd', nodes: [{ id: 'n1' }], notes: [], styles: { n1: { fill: '#f00' } } })
    expect(pruneOrphans(p)).toBe(p)
    const q = pruneOrphans(project({ id: 'd', nodes: [], notes: [], styles: { x: { fill: '#f00' } } }))
    expect('styles' in q.diagrams[0]).toBe(false)
  })
})
