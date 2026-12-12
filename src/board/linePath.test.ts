import { describe, expect, it } from 'vitest'
import { bendAt, lookOf, routedLine, shapedLine, shapeOf } from './linePath'

const box = (cx: number, cy: number) => ({ cx, cy, w: 100, h: 40 })

describe('shapedLine', () => {
  it('draws a straight line between the given points, stopped short by `trim`', () => {
    const l = shapedLine('straight', box(0, 0), box(300, 0), { x: 50, y: 0 }, { x: 250, y: 0 }, 10)
    expect(l.d).toBe('M50,0 L240,0')
    expect(l.end).toEqual({ x: 250, y: 0 })
    expect(l.angle).toBe(0)
  })
  it('bends a curve to one side and arrives along its end', () => {
    const l = shapedLine('curve', box(0, 0), box(300, 0), { x: 50, y: 0 }, { x: 250, y: 0 })
    expect(l.d.startsWith('M50,0 Q')).toBe(true)
    expect(l.mid.y).not.toBe(0)
    expect(l.angle).not.toBe(0)
  })
  it('leaves an elbow from the sides that face each other (right angles only)', () => {
    const l = shapedLine('elbow', box(0, 0), box(300, 100), { x: 0, y: 0 }, { x: 0, y: 0 })
    expect(l.d).toBe('M50,0 L150,0 L150,100 L250,100')
    expect(l.angle).toBe(0)
    const up = shapedLine('elbow', box(0, 300), box(0, 0), { x: 0, y: 0 }, { x: 0, y: 0 })
    expect(up.d).toBe('M0,280 L0,150 L0,150 L0,20')
    expect(up.angle).toBe(-Math.PI / 2)
  })
  it('pulls a curve and moves the middle of an elbow as `bend` says, and bendAt gives the bend back from the handle', () => {
    const a = box(0, 0)
    const b = box(300, 100)
    const p1 = { x: 50, y: 0 }
    const p2 = { x: 250, y: 100 }
    for (const bend of [-80, 30, 120]) {
      const c = shapedLine('curve', a, b, p1, p2, 0, bend)
      expect(bendAt('curve', a, b, p1, p2, c.mid)).toBe(bend)
    }
    const e = shapedLine('elbow', a, b, p1, p2, 0, 0.25)
    expect(e.d).toBe('M50,0 L100,0 L100,100 L250,100')
    expect(bendAt('elbow', a, b, p1, p2, e.mid)).toBe(0.25)
    // Dragged beyond the boxes, it stays between them.
    expect(bendAt('elbow', a, b, p1, p2, { x: 9999, y: 0 })).toBe(1)
    expect(bendAt('straight', a, b, p1, p2, { x: 1, y: 1 })).toBeUndefined()
  })
  it('says where and which way the line leaves its start (for the marks at that end)', () => {
    const c = shapedLine('curve', box(0, 0), box(300, 0), { x: 50, y: 0 }, { x: 250, y: 0 }, 0, 100)
    expect(c.start).toEqual({ x: 50, y: 0 })
    expect(c.startAngle).toBeCloseTo(Math.atan2(100, 100))
    const e = shapedLine('elbow', box(300, 0), box(0, 100), { x: 0, y: 0 }, { x: 0, y: 0 })
    expect(e.start).toEqual({ x: 250, y: 0 })
    expect(e.startAngle).toBe(Math.PI)
  })
  it('runs an elbow the way it is told, whatever the boxes lie like', () => {
    const side = shapedLine('elbow', box(0, 0), box(300, 100), { x: 0, y: 0 }, { x: 0, y: 0 })
    expect(side.startAngle).toBe(0)
    const down = shapedLine('elbow', box(0, 0), box(300, 100), { x: 0, y: 0 }, { x: 0, y: 0 }, 0, undefined, 'v')
    expect(down.startAngle).toBe(Math.PI / 2)
    expect(lookOf({ shape: 'elbow', elbowAxis: 'v' })).toEqual({ shape: 'elbow', elbowAxis: 'v' })
    expect(lookOf({ shape: 'elbow', elbowAxis: 'x' as never })).toEqual({ shape: 'elbow' })
  })
  it('draws a line through the points put on it', () => {
    const l = routedLine('straight', { x: 0, y: 0 }, { x: 100, y: 0 }, [{ x: 50, y: 50 }])
    expect(l.d).toBe('M0,0 L50,50 L100,0')
    expect(l.angle).toBeCloseTo(Math.atan2(-50, 50))
    expect(l.startAngle).toBeCloseTo(Math.PI / 4)
    expect(l.mid).toEqual({ x: 50, y: 50 })
    const c = routedLine('curve', { x: 0, y: 0 }, { x: 100, y: 0 }, [{ x: 50, y: 50 }], 10)
    expect(c.d.startsWith('M0,0 C')).toBe(true)
    expect(c.d.split('C').length).toBe(3)
    expect(c.end).toEqual({ x: 100, y: 0 })
  })
  it('keeps the points of a stored line, valid ones only', () => {
    expect(lookOf({ points: [{ x: 1, y: 2 }, { x: NaN, y: 0 }] })).toEqual({ points: [{ x: 1, y: 2 }] })
    expect(lookOf({ points: [] })).toEqual({})
  })
  it('keeps only a valid look from stored data', () => {
    expect(lookOf({ shape: 'curve', curveBend: 40, elbowBend: 3 })).toEqual({ shape: 'curve', curveBend: 40, elbowBend: 1 })
    expect(lookOf({ shape: 'zigzag' as never, curveBend: NaN })).toEqual({})
    expect(lookOf(undefined)).toEqual({})
  })
  it('knows only three shapes (anything else is straight)', () => {
    expect(shapeOf('curve')).toBe('curve')
    expect(shapeOf('elbow')).toBe('elbow')
    expect(shapeOf(undefined)).toBe('straight')
    expect(shapeOf('zigzag')).toBe('straight')
  })
})
