import { describe, expect, it } from 'vitest'
import { migrate } from '../project'
import { moveNotes, normalizeNotes, pruneNotes } from './noteData'
import type { Note } from '../types'

const note = (id: string, targets: string[]): Note => ({ id, x: 0, y: 0, text: '', targets })
const project = (diagrams: Record<string, unknown>[]) => migrate({ version: 2, name: 'x', entities: [], actors: [], useCases: [], diagrams })

describe('memos', () => {
  it('reads every stored shape of targets as a list of ids', () => {
    expect(
      normalizeNotes([
        { id: 'a', x: 1, y: 2, text: 't', target: { kind: 'entity', id: 'e1' } },
        { id: 'b', x: 0, y: 0, text: '', target: null },
        { id: 'c', x: 0, y: 0, text: '', targets: [{ kind: 'relation', id: 'r1' }, 'e2'] },
        { id: 'd', x: 0, y: 0, text: '', target: 'u1' },
      ]).map((n) => n.targets),
    ).toEqual([['e1'], [], ['r1', 'e2'], ['u1']])
  })
  it('opens older files: ER memos with { kind, id } targets, use case memos under `ucNotes`', () => {
    const p = project([
      { id: 'd1', type: 'er', name: 'ER', placements: [], relations: [], notes: [{ id: 'n1', x: 1, y: 2, text: 't', targets: [{ kind: 'entity', id: 'e1' }] }] },
      { id: 'd2', type: 'usecase', name: 'UC', ucPlacements: [], ucLinks: [], boundaries: [], ucNotes: [{ id: 'n2', x: 0, y: 0, text: 'u', target: 'a1', color: '#e57373' }] },
    ])
    expect(p.diagrams.map((d) => d.notes.map((n) => [n.id, n.targets]))).toEqual([[['n1', ['e1']]], [['n2', ['a1']]]])
    // a memo's colour is a style of the diagram now
    expect(p.diagrams[1].styles).toEqual({ 'note:n2': { fill: '#e57373', stroke: '#e57373' } })
    expect('color' in p.diagrams[1].notes[0]).toBe(false)
    expect('ucNotes' in p.diagrams[1]).toBe(false)
  })
  it('keeps a memo while it has a target left, drops it with the last one, leaves free memos alone', () => {
    const out = pruneNotes([note('a', ['1', '2']), note('b', ['1']), note('c', [])], new Set(['1']))
    expect(out.map((n) => n.id)).toEqual(['a', 'c'])
    expect(out[0].targets).toEqual(['2'])
  })
  it('applies moves and corner-drag sizes by node id', () => {
    const out = moveNotes([note('a', []), note('b', [])], new Map([['note:a', { x: 5, y: 6 }]]), new Map([['note:b', { width: 240.4, height: 99.6 }]]))
    expect(out.map((n) => [n.x, n.y, n.w, n.h])).toEqual([
      [5, 6, undefined, undefined],
      [0, 0, 240, 100],
    ])
  })
})
