import { describe, expect, it } from 'vitest'
import { migrate } from '../project'
import { isColor, normalizeStyles, paint, pruneStyles, styleSheet } from './styles'

describe('object colours', () => {
  it('keeps only valid colours', () => {
    expect(normalizeStyles({ a: { fill: '#e57373', stroke: 'red' }, b: { fill: 'x' }, c: null, d: { stroke: '#abc' } })).toEqual({ a: { fill: '#e57373' }, d: { stroke: '#abc' } })
    expect(isColor('#12345')).toBe(false)
  })
  it('sets and clears one colour, and drops an object left with none', () => {
    const a = paint(undefined, ['x', 'y'], 'fill', '#e57373')
    expect(a).toEqual({ x: { fill: '#e57373' }, y: { fill: '#e57373' } })
    const b = paint(a, ['x'], 'stroke', '#6fa8dc')
    expect(b.x).toEqual({ fill: '#e57373', stroke: '#6fa8dc' })
    expect(paint(b, ['x'], 'fill', undefined).x).toEqual({ stroke: '#6fa8dc' })
    expect(paint(a, ['y'], 'fill', undefined)).toEqual({ x: { fill: '#e57373' } })
  })
  it('forgets the colours of objects that are gone', () => {
    const s = { a: { fill: '#e57373' }, b: { fill: '#e57373' } }
    expect(pruneStyles(s, new Set(['a']))).toEqual({ a: { fill: '#e57373' } })
    expect(pruneStyles(s, new Set(['a', 'b']))).toBe(s)
  })
  it('writes rules for nodes, lines and things drawn outside React Flow', () => {
    const css = styleSheet({ n1: { fill: '#e57373', stroke: '#6fa8dc' }, e1: { stroke: '#7cc47c' } })
    expect(css).toContain('.react-flow__node[data-id="n1"]')
    expect(css).toContain('.react-flow__edge[data-id="e1"] path')
    expect(css).toContain('[data-obj="n1"]')
    expect(css).toContain('[data-obj="n1"].ent-col:not(.sel){background:')
    expect(styleSheet(undefined)).toBe('')
  })
  it('reads the colours older files hold on memos and mind map topics as styles', () => {
    const p = migrate({
      version: 2,
      id: 'p',
      entities: [],
      name: 'p',
      diagrams: [
        { id: 'd1', type: 'er', name: 'ER', placements: [], relations: [], notes: [{ id: 'n1', x: 0, y: 0, text: '', targets: [], color: '#e57373' }] },
        {
          id: 'd2',
          type: 'mindmap',
          name: 'MM',
          topics: [
            { id: 't1', text: 'a', color: 0, x: 0, y: 0 },
            { id: 't2', text: 'b', color: 2, x: 0, y: 0 },
          ],
          branches: [{ id: 'b1', from: 't1', to: 't2' }],
          notes: [],
        },
      ],
    })
    expect(p.diagrams[0].styles).toEqual({ 'note:n1': { fill: '#e57373', stroke: '#e57373' } })
    expect(p.diagrams[1].styles).toEqual({ t2: { fill: '#e8912d', stroke: '#e8912d' }, b1: { stroke: '#e8912d' } })
    expect('color' in p.diagrams[0].notes[0]).toBe(false)
  })
})
