import type { LineLook, LineShape } from '../types'
import { tr } from '../i18n'

// The path of a line between two boxes, as straight, a gentle curve, or right-angled (an elbow).
// The caller gives where the straight line would leave each box (`p1`, `p2`); an elbow leaves from the sides of the boxes instead.
// `bend` is how far the line is pulled (the handle on a chosen line sets it): for a curve, how far (px, to the left of the way from p1 to p2)
// the control point lies from the middle of the chord (a quarter of the length when not given); for an elbow, where the middle part of it
// lies between the two boxes, 0 to 1 (the middle when not given).

export type Pt = { x: number; y: number }
export type LineBox = { cx: number; cy: number; w: number; h: number }

export interface ShapedLine {
  // The SVG path, stopped `trim` short of the end (for an arrow head that is drawn by itself).
  d: string
  // Where the line really ends, and the direction it arrives in (radians).
  end: Pt
  angle: number
  // Where it starts, and the direction it leaves in.
  start: Pt
  startAngle: number
  // A point in the middle (where a label goes, and the handle that bends the line).
  mid: Pt
}

export const MAX_POINTS = 12
export const LINE_SHAPES: LineShape[] = ['straight', 'curve', 'elbow']
export const shapeOf = (s: unknown): LineShape => (s === 'curve' || s === 'elbow' ? s : 'straight')
// The look of a stored line, keeping only what is valid (for the normalizers of every kind; a straight line keeps nothing).
export const lookOf = (l: Partial<LineLook> | undefined): LineLook => ({
  ...(l?.shape === 'curve' || l?.shape === 'elbow' || l?.shape === 'straight' ? { shape: l.shape } : {}),
  ...(typeof l?.curveBend === 'number' && isFinite(l.curveBend) ? { curveBend: l.curveBend } : {}),
  ...(Array.isArray(l?.points) && l.points.length
    ? {
        points: l.points
          .filter((q) => q && Number.isFinite(q.x) && Number.isFinite(q.y))
          .slice(0, MAX_POINTS)
          .map((q) => ({ x: q.x, y: q.y })),
      }
    : {}),
  ...(l?.elbowAxis === 'h' || l?.elbowAxis === 'v' ? { elbowAxis: l.elbowAxis } : {}),
  ...(typeof l?.elbowBend === 'number' && isFinite(l.elbowBend) ? { elbowBend: Math.min(1, Math.max(0, l.elbowBend)) } : {}),
})

const move = (p: Pt, angle: number, len: number): Pt => ({ x: p.x + Math.cos(angle) * len, y: p.y + Math.sin(angle) * len })

// An elbow leaves the sides that face each other: sideways when the boxes lie more side by side than one above the other.
// `axis` makes it run sideways ('h') or up and down ('v') whatever the way the boxes lie (the handle sets it).
export function elbowOf(a: LineBox, b: LineBox, axis?: 'h' | 'v') {
  const dx = b.cx - a.cx
  const dy = b.cy - a.cy
  if (axis ? axis === 'h' : Math.abs(dx) * a.h >= Math.abs(dy) * a.w) {
    const sg = Math.sign(dx || 1)
    return { horizontal: true, s: { x: a.cx + sg * (a.w / 2), y: a.cy }, e: { x: b.cx - sg * (b.w / 2), y: b.cy }, angle: dx >= 0 ? 0 : Math.PI }
  }
  const sg = Math.sign(dy || 1)
  return { horizontal: false, s: { x: a.cx, y: a.cy + sg * (a.h / 2) }, e: { x: b.cx, y: b.cy - sg * (b.h / 2) }, angle: dy >= 0 ? Math.PI / 2 : -Math.PI / 2 }
}

export function shapedLine(shape: LineShape, a: LineBox, b: LineBox, p1: Pt, p2: Pt, trim = 0, bend?: number, axis?: 'h' | 'v'): ShapedLine {
  if (shape === 'curve') {
    const dx = p2.x - p1.x
    const dy = p2.y - p1.y
    const len = Math.hypot(dx, dy) || 1
    const off = bend ?? len * 0.25
    const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }
    const c = { x: mid.x - (dy / len) * off, y: mid.y + (dx / len) * off }
    const angle = Math.atan2(p2.y - c.y, p2.x - c.x)
    const stop = move(p2, angle, -trim)
    // The middle of a quadratic curve is halfway between the control point and the middle of the chord.
    return { d: `M${p1.x},${p1.y} Q${c.x},${c.y} ${stop.x},${stop.y}`, end: p2, angle, start: p1, startAngle: Math.atan2(c.y - p1.y, c.x - p1.x), mid: { x: (mid.x + c.x) / 2, y: (mid.y + c.y) / 2 } }
  }
  if (shape === 'elbow') {
    const { horizontal, s, e, angle } = elbowOf(a, b, axis)
    const f = bend ?? 0.5
    const stop = move(e, angle, -trim)
    if (horizontal) {
      const mx = s.x + (e.x - s.x) * f
      return { d: `M${s.x},${s.y} L${mx},${s.y} L${mx},${e.y} L${stop.x},${e.y}`, end: e, angle, start: s, startAngle: angle, mid: { x: mx, y: (s.y + e.y) / 2 } }
    }
    const my = s.y + (e.y - s.y) * f
    return { d: `M${s.x},${s.y} L${s.x},${my} L${e.x},${my} L${e.x},${stop.y}`, end: e, angle, start: s, startAngle: angle, mid: { x: (s.x + e.x) / 2, y: my } }
  }
  const angle = Math.atan2(p2.y - p1.y, p2.x - p1.x)
  const stop = move(p2, angle, -trim)
  return { d: `M${p1.x},${p1.y} L${stop.x},${stop.y}`, end: p2, angle, start: p1, startAngle: angle, mid: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 } }
}

// A line through points the user put on it (straight: a polyline; curve: smooth through each). `trim` as in shapedLine.
export function routedLine(shape: 'straight' | 'curve', p1: Pt, p2: Pt, pts: Pt[], trim = 0): ShapedLine {
  const v = [p1, ...pts, p2]
  // The middle of the way along the points (where a word goes).
  const lens = v.slice(1).map((q, i) => Math.hypot(q.x - v[i].x, q.y - v[i].y))
  let left = lens.reduce((s, x) => s + x, 0) / 2
  let mid = v[0]
  for (let i = 0; i < lens.length; i++) {
    if (left <= lens[i] || i === lens.length - 1) {
      const t = lens[i] ? Math.min(1, left / lens[i]) : 0
      mid = { x: v[i].x + (v[i + 1].x - v[i].x) * t, y: v[i].y + (v[i + 1].y - v[i].y) * t }
      break
    }
    left -= lens[i]
  }
  if (shape === 'straight') {
    const last = v[v.length - 2]
    const angle = Math.atan2(p2.y - last.y, p2.x - last.x)
    const stop = move(p2, angle, -trim)
    const body = v.slice(1, -1).map((q) => `L${q.x},${q.y}`)
    return { d: [`M${p1.x},${p1.y}`, ...body, `L${stop.x},${stop.y}`].join(' '), end: p2, angle, start: p1, startAngle: Math.atan2(v[1].y - p1.y, v[1].x - p1.x), mid }
  }
  // Catmull-Rom through the points, as cubic Beziers.
  const at = (i: number) => v[Math.min(v.length - 1, Math.max(0, i))]
  const segs = v.slice(0, -1).map((q, i) => {
    const r = v[i + 1]
    const c1 = { x: q.x + (r.x - at(i - 1).x) / 6, y: q.y + (r.y - at(i - 1).y) / 6 }
    const c2 = { x: r.x - (at(i + 2).x - q.x) / 6, y: r.y - (at(i + 2).y - q.y) / 6 }
    return { q, r, c1, c2 }
  })
  const lastSeg = segs[segs.length - 1]
  const angle = Math.atan2(p2.y - lastSeg.c2.y, p2.x - lastSeg.c2.x)
  const stop = move(p2, angle, -trim)
  const d = [`M${p1.x},${p1.y}`, ...segs.map((s, i) => `C${s.c1.x},${s.c1.y} ${s.c2.x},${s.c2.y} ${i === segs.length - 1 ? `${stop.x},${stop.y}` : `${s.r.x},${s.r.y}`}`)].join(' ')
  return { d, end: p2, angle, start: p1, startAngle: Math.atan2(segs[0].c1.y - p1.y, segs[0].c1.x - p1.x), mid }
}

// The `bend` that makes the line pass through `pt` (where the handle was dragged to); undefined for a straight line.
export function bendAt(shape: LineShape, a: LineBox, b: LineBox, p1: Pt, p2: Pt, pt: Pt, axis?: 'h' | 'v'): number | undefined {
  if (shape === 'curve') {
    const dx = p2.x - p1.x
    const dy = p2.y - p1.y
    const len = Math.hypot(dx, dy) || 1
    const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }
    // The curve's middle is halfway to the control point, so the control point is twice as far.
    return Math.round((((pt.x - mid.x) * -dy + (pt.y - mid.y) * dx) / len) * 2)
  }
  if (shape === 'elbow') {
    const { horizontal, s, e } = elbowOf(a, b, axis)
    const span = horizontal ? e.x - s.x : e.y - s.y
    if (!span) return 0.5
    const f = ((horizontal ? pt.x - s.x : pt.y - s.y) / span) as number
    return Math.round(Math.min(1, Math.max(0, f)) * 100) / 100
  }
  return undefined
}

export const SHAPE_LABEL: Record<LineShape, () => string> = { straight: () => tr('直線'), curve: () => tr('曲線'), elbow: () => tr('折れ線') }

// The icons of the three shapes (for the bar of a chosen line).
export const SHAPE_ICON: Record<LineShape, string> = {
  straight: 'M4 20L20 4',
  curve: 'M4 20Q4 6 20 6',
  elbow: 'M4 20V12H20V4',
}
