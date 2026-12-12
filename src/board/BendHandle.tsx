import { useRef } from 'react'
import { useReactFlow } from '@xyflow/react'
import type { LineLook, LineShape } from '../types'
import { bendAt, elbowOf, MAX_POINTS, routedLine, shapedLine, shapeOf, type LineBox, type Pt } from './linePath'

// The round handle in the middle of a chosen curve or elbow: drag it (mouse, finger or pen) to bend the line, double-click (double-tap) to put it back.
// It is drawn inside the line's own SVG group; `onMove` gets the pointer in diagram coordinates.
export function BendHandle({ at, onMove, onReset, onEnd }: { at: Pt; onMove: (pt: Pt) => void; onReset: () => void; onEnd?: () => void }) {
  const { screenToFlowPosition } = useReactFlow()
  const grab = useRef(false)
  return (
    <circle
      className="bend-handle nopan nodrag"
      cx={at.x}
      cy={at.y}
      r={7}
      onPointerDown={(e) => {
        e.stopPropagation()
        grab.current = true
        try {
          e.currentTarget.setPointerCapture(e.pointerId)
        } catch {
          /* the pointer is gone already */
        }
      }}
      onPointerMove={(e) => {
        if (grab.current) onMove(screenToFlowPosition({ x: e.clientX, y: e.clientY }))
      }}
      onPointerUp={(e) => {
        grab.current = false
        onEnd?.()
        try {
          e.currentTarget.releasePointerCapture(e.pointerId)
        } catch {
          /* not captured */
        }
      }}
      onPointerCancel={() => {
        grab.current = false
        onEnd?.()
      }}
      // The handle is drawn inside the line: without this, letting go of it would count as a click on the line.
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation()
        onReset()
      }}
    />
  )
}

// The two numbers a line keeps for its shape: how far a curve is pulled, and where the middle part of an elbow lies.
export const bendOf = (shape: LineShape, l: LineLook) => (shape === 'curve' ? l.curveBend : shape === 'elbow' ? l.elbowBend : undefined)
// `axis`: which way an elbow runs first ('h' sideways, 'v' up and down; null puts it back to what the boxes' places say; not given, it stays).
export const withBend = <T extends LineLook>(l: T, shape: LineShape, v: number | undefined, axis?: 'h' | 'v' | null): T =>
  shape === 'curve' ? { ...l, curveBend: v } : shape === 'elbow' ? { ...l, elbowBend: v, ...(axis === undefined ? {} : { elbowAxis: axis ?? undefined }) } : l

// What the board gives a line's edge (in `data.look`): how the line is drawn, and how to save a new bend.
export interface LookData extends LineLook {
  onBend?: (shape: LineShape, v: number | undefined, axis?: 'h' | 'v' | null) => void
  // Saves the points the line goes through (none: undefined).
  onPoints?: (pts: Pt[] | undefined) => void
}

export const withPoints = <T extends LineLook>(l: T, pts: Pt[] | undefined): T => ({ ...l, points: pts && pts.length ? pts : undefined })

// The line of an edge as its look says (`fallback`: the shape when none is stored, straight for most kinds).
export function lookedLine(look: LookData | undefined, a: LineBox, b: LineBox, p1: Pt, p2: Pt, trim = 0, fallback: LineShape = 'straight') {
  const shape = look?.shape ? shapeOf(look.shape) : fallback
  if (shape !== 'elbow' && look?.points?.length) return { shape, ln: routedLine(shape, p1, p2, look.points, trim) }
  return { shape, ln: shapedLine(shape, a, b, p1, p2, trim, bendOf(shape, look ?? {}), look?.elbowAxis) }
}

// Where a line's word goes: the middle of the line, moved up out of the way while the handle sits there (it would cover the word and could not be taken hold of).
export const labelAt = (mid: Pt, _shape: LineShape, selected?: boolean): Pt => (selected ? { x: mid.x, y: mid.y - 22 } : mid)

// The handles of a chosen straight line or curve, as in a modelling tool: a round one on each point the line goes through (drag to move it, double-click to take it away),
// and a hollow one in the middle of each stretch (drag it out to make a new point there). `mids`: where those lie when there are no points yet (the middle of the line).
function PointHandles({ pts, mids, onPoints }: { pts: Pt[]; mids: Pt[]; onPoints: (pts: Pt[] | undefined) => void }) {
  const { screenToFlowPosition } = useReactFlow()
  const drag = useRef<{ kind: 'pt' | 'mid'; i: number } | null>(null)
  const now = useRef(pts)
  now.current = pts
  const put = (next: Pt[]) => {
    now.current = next
    onPoints(next)
  }
  const grab = (kind: 'pt' | 'mid', i: number) => (e: React.PointerEvent<SVGCircleElement>) => {
    e.stopPropagation()
    drag.current = { kind, i }
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      /* the pointer is gone already */
    }
  }
  const move = (e: React.PointerEvent<SVGCircleElement>) => {
    const d = drag.current
    if (!d) return
    const p = screenToFlowPosition({ x: e.clientX, y: e.clientY })
    if (d.kind === 'mid') {
      if (now.current.length >= MAX_POINTS) return
      drag.current = { kind: 'pt', i: d.i }
      put([...now.current.slice(0, d.i), p, ...now.current.slice(d.i)])
    } else put(now.current.map((q, k) => (k === d.i ? p : q)))
  }
  const release = (e: React.PointerEvent<SVGCircleElement>) => {
    drag.current = null
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      /* not captured */
    }
  }
  const common = { onPointerMove: move, onPointerUp: release, onPointerCancel: () => (drag.current = null), onClick: (e: React.MouseEvent) => e.stopPropagation() }
  return (
    <>
      {mids.map((m, i) => (
        <circle key={`m${i}`} className="bend-handle bend-mid nopan nodrag" cx={m.x} cy={m.y} r={5} onPointerDown={grab('mid', i)} {...common} />
      ))}
      {pts.map((q, i) => (
        <circle
          key={`p${i}`}
          className="bend-handle nopan nodrag"
          cx={q.x}
          cy={q.y}
          r={7}
          onPointerDown={grab('pt', i)}
          {...common}
          onDoubleClick={(e) => {
            e.stopPropagation()
            put(now.current.filter((_, k) => k !== i))
          }}
        />
      ))}
    </>
  )
}

// The handles of a chosen line: for a straight line or a curve, the points it goes through (see PointHandles); for an elbow, one handle that moves its middle part.
// Dragging an elbow's handle well away across that (a long pull the other way) turns the elbow: it then runs the other way first.
// Nothing for a line not chosen, or a board that cannot save. `free` false: no points for a straight line (the kind has its own way of bending it).
export function LookHandle({
  look,
  shape,
  selected,
  a,
  b,
  p1,
  p2,
  at,
  free = true,
}: {
  look: LookData | undefined
  shape: LineShape
  selected?: boolean
  a: LineBox
  b: LineBox
  p1: Pt
  p2: Pt
  at: Pt
  free?: boolean
}) {
  const anchor = useRef<Pt | null>(null)
  if (!selected || !look) return null
  if (shape !== 'elbow') {
    if (!look.onPoints || (shape === 'straight' && !free)) return null
    const pts = look.points ?? []
    const v = [p1, ...pts, p2]
    return <PointHandles pts={pts} mids={pts.length ? v.slice(1).map((q, i) => ({ x: (q.x + v[i].x) / 2, y: (q.y + v[i].y) / 2 })) : [at]} onPoints={look.onPoints} />
  }
  if (!look.onBend) return null
  const save = look.onBend
  return (
    <BendHandle
      at={at}
      onEnd={() => (anchor.current = null)}
      onReset={() => save(shape, undefined, null)}
      onMove={(pt) => {
        const axis = look.elbowAxis
        const horizontal = elbowOf(a, b, axis).horizontal
        const from = (anchor.current ??= pt)
        const along = Math.abs(horizontal ? pt.x - from.x : pt.y - from.y)
        const across = Math.abs(horizontal ? pt.y - from.y : pt.x - from.x)
        if (across > 48 && across > along * 1.5) {
          const turned = horizontal ? 'v' : 'h'
          anchor.current = pt
          return save(shape, bendAt(shape, a, b, p1, p2, pt, turned), turned)
        }
        save(shape, bendAt(shape, a, b, p1, p2, pt, axis))
      }}
    />
  )
}
