import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { boxAt, markDropTarget } from './useBoard'

// Round dots on both ends of the chosen arrow. Dragging one onto another box moves that end there.
// They are laid over the stage and placed from the arrow as drawn, so they fit every kind of arrow.

export type EdgeEnd = 'from' | 'to'
type Point = { x: number; y: number }

// Where the arrow's drawn path starts and ends, relative to the stage (null while it is not drawn).
function endsOf(stage: HTMLElement, edgeId: string): [Point, Point] | null {
  const path = [...stage.querySelectorAll<SVGPathElement>('.react-flow__edge')].find((el) => el.getAttribute('data-id') === edgeId)?.querySelector<SVGPathElement>('path.react-flow__edge-path')
  const m = path?.getScreenCTM()
  if (!path || !m) return null
  const box = stage.getBoundingClientRect()
  const at = (len: number): Point => {
    const p = new DOMPoint(path.getPointAtLength(len).x, path.getPointAtLength(len).y).matrixTransform(m)
    return { x: p.x - box.left, y: p.y - box.top }
  }
  return [at(0), at(path.getTotalLength())]
}

export function EdgeGrips({
  stage,
  edgeId,
  centers,
  nodeSelector,
  onGrab,
  onMove,
}: {
  stage: RefObject<HTMLElement | null>
  // null while no line is chosen: the component stays mounted, so that it can never be left behind.
  edgeId: string | null
  // Centres of the boxes at the `from` and the `to` end, relative to the stage (null when not known).
  centers: () => { from: Point | null; to: Point | null }
  // CSS selector of the boxes an end may be dropped on.
  nodeSelector: string
  // A dot was taken hold of and is being dragged.
  onGrab?: () => void
  // Called with the end and the id of the box it was dropped on (null when it was dropped on none).
  onMove: (end: EdgeEnd, nodeId: string | null) => void
}) {
  const [ends, setEnds] = useState<Record<EdgeEnd, Point> | null>(null)
  const [drag, setDrag] = useState<{ end: EdgeEnd; x: number; y: number } | null>(null)
  // Where the pointer went down on a dot; it is a drag only once it has moved away (a mere click moves nothing).
  const down = useRef<{ x: number; y: number } | null>(null)
  const stop = () => {
    down.current = null
    markDropTarget(null)
    setDrag(null)
  }
  const centersRef = useRef(centers)
  centersRef.current = centers

  // The arrow moves with the boxes, the pan and the zoom: follow it every frame while it is chosen.
  useEffect(() => {
    setEnds(null)
    setDrag(null)
    if (!edgeId) return
    let raf = 0
    const tick = () => {
      const el = stage.current
      const e = el && endsOf(el, edgeId)
      if (e) {
        // Which end of the path belongs to which box: the one lying nearer to it.
        const c = centersRef.current()
        const d = (p: Point, q: Point | null) => (q ? Math.hypot(p.x - q.x, p.y - q.y) : 0)
        const straight = d(e[0], c.from) + d(e[1], c.to) <= d(e[1], c.from) + d(e[0], c.to)
        const next = straight ? { from: e[0], to: e[1] } : { from: e[1], to: e[0] }
        setEnds((prev) => (prev && prev.from.x === next.from.x && prev.from.y === next.from.y && prev.to.x === next.to.x && prev.to.y === next.to.y ? prev : next))
      } else setEnds(null)
      raf = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line
  }, [edgeId])

  if (!edgeId || !ends) return null
  const pos = (ev: ReactPointerEvent): Point => {
    const box = stage.current?.getBoundingClientRect()
    return { x: ev.clientX - (box?.left ?? 0), y: ev.clientY - (box?.top ?? 0) }
  }
  const move = (ev: ReactPointerEvent, end: EdgeEnd) => {
    const d = down.current
    if (!d || !ev.currentTarget.hasPointerCapture(ev.pointerId)) return
    if (!drag && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 6) return
    if (!drag) onGrab?.()
    setDrag({ end, ...pos(ev) })
    // The box the end would move to is outlined.
    markDropTarget(boxAt(ev.clientX, ev.clientY, nodeSelector))
  }
  const drop = (ev: ReactPointerEvent, end: EdgeEnd) => {
    const dragged = !!drag
    stop()
    if (dragged) onMove(end, boxAt(ev.clientX, ev.clientY, nodeSelector)?.dataset.id ?? null)
  }
  const fixed = drag ? ends[drag.end === 'from' ? 'to' : 'from'] : null
  return (
    <>
      {drag && fixed && (
        <svg style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 1999 }}>
          <path className="rel-preview" d={`M${fixed.x},${fixed.y} L${drag.x},${drag.y}`} />
        </svg>
      )}
      {(['from', 'to'] as const).map((end) => (
        <div
          key={end}
          className="grip on nopan nodrag"
          style={{ transform: `translate(-50%, -50%) translate(${ends[end].x}px, ${ends[end].y}px)` }}
          onPointerDown={(ev) => {
            ev.stopPropagation()
            ev.currentTarget.setPointerCapture(ev.pointerId)
            down.current = { x: ev.clientX, y: ev.clientY }
          }}
          onPointerMove={(ev) => move(ev, end)}
          onPointerUp={(ev) => drop(ev, end)}
          onPointerCancel={stop}
          onLostPointerCapture={stop}
        />
      ))}
    </>
  )
}
