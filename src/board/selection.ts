import { useEffect } from 'react'
import { SelectionMode, useReactFlow, useStoreApi, type NodeChange } from '@xyflow/react'

// Keys that add to / remove from the current selection when clicking a node.
export const MULTI_KEYS = ['Shift', 'Meta', 'Control']

// In select mode (touch and pen have no modifier keys) every click counts as one made with Shift.
let selectModeOn = false
export const hasModifier = (ev: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => selectModeOn || ev.shiftKey || ev.metaKey || ev.ctrlKey

// Call from every board: in select mode a tap adds a box to the selection (or takes it out) instead of replacing it.
export function useSelectMode(on: boolean) {
  const store = useStoreApi()
  useEffect(() => {
    selectModeOn = on
    store.setState({ multiSelectionActive: on })
    if (!on) return
    // React Flow turns it off whenever a multi-selection key is released.
    const off = store.subscribe((s) => {
      if (!s.multiSelectionActive) store.setState({ multiSelectionActive: true })
    })
    return () => {
      off()
      selectModeOn = false
    }
  }, [on, store])
}

// Applies React Flow's `select` changes to a set of selected node ids. Returns the same set when nothing changed.
export function applySelectChanges(current: Set<string>, changes: NodeChange[], accept: (id: string) => boolean = () => true): Set<string> {
  let next = current
  for (const c of changes) {
    if (c.type !== 'select' || !accept(c.id)) continue
    if (next.has(c.id) === c.selected) continue
    if (next === current) next = new Set(current)
    if (c.selected) next.add(c.id)
    else next.delete(c.id)
  }
  return next
}

// Shift+drag always draws a selection box. In "select mode" a plain drag does too (for touch and pen,
// which have no Shift key); the canvas is then moved with two fingers.
export const selectionFlowProps = (selectMode: boolean) => ({
  selectionKeyCode: 'Shift',
  multiSelectionKeyCode: MULTI_KEYS,
  selectionMode: SelectionMode.Partial,
  selectionOnDrag: selectMode,
  // React Flow never starts a selection box with a finger while the canvas can be panned by one, so panning is off in select mode.
  // `useTwoFingerNavigation` then moves and zooms the canvas with two fingers.
  panOnDrag: !selectMode,
})

// Select mode: two fingers move and pinch-zoom the canvas (React Flow's own touch panning is off, see above).
export function useTwoFingerNavigation(on: boolean) {
  const store = useStoreApi()
  const { getViewport, setViewport } = useReactFlow()
  useEffect(() => {
    if (!on) return
    const fingers = new Map<number, { x: number; y: number }>()
    let start: { cx: number; cy: number; dist: number; vx: number; vy: number; zoom: number } | null = null
    // The board's element is not in the store until React Flow has mounted, so listen on the document.
    const inBoard = (ev: PointerEvent) => {
      const dom = store.getState().domNode
      return !!dom && ev.target instanceof Node && dom.contains(ev.target)
    }
    const measure = () => {
      const [a, b] = [...fingers.values()]
      const r = store.getState().domNode!.getBoundingClientRect()
      return { cx: (a.x + b.x) / 2 - r.left, cy: (a.y + b.y) / 2 - r.top, dist: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) }
    }
    const down = (ev: PointerEvent) => {
      if (ev.pointerType !== 'touch' || !inBoard(ev)) return
      fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
      if (fingers.size !== 2) return
      // The first finger may have begun a selection box: drop it.
      store.setState({ userSelectionActive: false, userSelectionRect: null })
      const v = getViewport()
      start = { ...measure(), vx: v.x, vy: v.y, zoom: v.zoom }
    }
    const move = (ev: PointerEvent) => {
      if (!fingers.has(ev.pointerId)) return
      fingers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY })
      if (fingers.size !== 2 || !start) return
      const now = measure()
      const { minZoom, maxZoom } = store.getState()
      const zoom = Math.min(maxZoom, Math.max(minZoom, (start.zoom * now.dist) / start.dist))
      // Keep the canvas point that was under the starting centre under the current centre.
      const px = (start.cx - start.vx) / start.zoom
      const py = (start.cy - start.vy) / start.zoom
      setViewport({ x: now.cx - px * zoom, y: now.cy - py * zoom, zoom })
    }
    const up = (ev: PointerEvent) => {
      fingers.delete(ev.pointerId)
      start = null
    }
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('pointermove', move, true)
    document.addEventListener('pointerup', up, true)
    document.addEventListener('pointercancel', up, true)
    return () => {
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('pointermove', move, true)
      document.removeEventListener('pointerup', up, true)
      document.removeEventListener('pointercancel', up, true)
    }
  }, [on, store, getViewport, setViewport])
}

// Outline of the nodes with the given ids, in screen pixels relative to `stage`.
export function boundsOf(ids: Iterable<string>, stage: DOMRect) {
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  for (const id of ids) {
    const r = document.querySelector(`.react-flow__node[data-id="${CSS.escape(id)}"]`)?.getBoundingClientRect()
    if (!r) continue
    left = Math.min(left, r.left)
    top = Math.min(top, r.top)
    right = Math.max(right, r.right)
  }
  return left === Infinity ? null : { x: left - stage.left, y: top - stage.top, w: right - left }
}
