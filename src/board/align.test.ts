import { describe, expect, it } from 'vitest'
import { alignMoves } from './align'

const rects = [
  { id: 'a', x: 0, y: 0, w: 100, h: 40 },
  { id: 'b', x: 60, y: 100, w: 200, h: 80 },
  { id: 'c', x: 300, y: 50, w: 50, h: 20 },
]

describe('alignMoves', () => {
  it('lines up left edges on the leftmost box', () => {
    expect(Object.fromEntries(alignMoves(rects, 'left'))).toEqual({ b: { x: 0, y: 100 }, c: { x: 0, y: 50 } })
  })
  it('lines up right edges on the rightmost box', () => {
    expect(Object.fromEntries(alignMoves(rects, 'right'))).toEqual({ a: { x: 250, y: 0 }, b: { x: 150, y: 100 } })
  })
  it('centres the boxes on the middle of them all', () => {
    expect(Object.fromEntries(alignMoves(rects, 'center'))).toEqual({ a: { x: 125, y: 0 }, b: { x: 75, y: 100 }, c: { x: 150, y: 50 } })
  })
  it('lines up tops and bottoms', () => {
    expect(Object.fromEntries(alignMoves(rects, 'top'))).toEqual({ b: { x: 60, y: 0 }, c: { x: 300, y: 0 } })
    expect(Object.fromEntries(alignMoves(rects, 'bottom'))).toEqual({ a: { x: 0, y: 140 }, c: { x: 300, y: 160 } })
  })
  it('lines up middles on the middle of them all', () => {
    expect(Object.fromEntries(alignMoves(rects, 'middle'))).toEqual({ a: { x: 0, y: 70 }, b: { x: 60, y: 50 }, c: { x: 300, y: 80 } })
  })
  it('spreads boxes with equal gaps between the two outermost', () => {
    const row = [
      { id: 'a', x: 0, y: 0, w: 100, h: 40 },
      { id: 'b', x: 110, y: 0, w: 100, h: 40 },
      { id: 'c', x: 400, y: 0, w: 100, h: 40 },
    ]
    expect(Object.fromEntries(alignMoves(row, 'spreadX'))).toEqual({ b: { x: 200, y: 0 } })
    const col = [
      { id: 'a', x: 0, y: 0, w: 10, h: 20 },
      { id: 'b', x: 0, y: 200, w: 10, h: 40 },
      { id: 'c', x: 0, y: 30, w: 10, h: 20 },
      { id: 'd', x: 0, y: 60, w: 10, h: 40 },
    ]
    expect(Object.fromEntries(alignMoves(col, 'spreadY'))).toEqual({ c: { x: 0, y: 60 }, d: { x: 0, y: 120 } })
    expect(alignMoves(row.slice(0, 2), 'spreadX').size).toBe(0)
  })
  it('leaves a single box alone', () => {
    expect(alignMoves(rects.slice(0, 1), 'left').size).toBe(0)
  })
})
