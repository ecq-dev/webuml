import { useCallback, useEffect, useRef, useState, type MutableRefObject, type PointerEvent as ReactPointerEvent, type RefObject } from 'react'
import { useReactFlow, type NodeChange } from '@xyflow/react'
import type { BoardHandle, Commit } from '../diagrams/types'
import type { Diagram, Project } from '../types'
import { applySelectChanges, boundsOf } from './selection'

// Plumbing every diagram board needs around React Flow: node changes, measured sizes, multi-selection
// and placing icon bubbles over nodes. The board keeps what is particular to its diagram.

type Size = { width: number; height: number }
type Point = { x: number; y: number }

// React Flow's node changes, sorted: moved nodes, nodes resized by the user (corner grips), sizes measured by
// the browser, and removed nodes. Moves and user resizes are diagram data; measured sizes are only for drawing.
export function splitNodeChanges(changes: NodeChange[]) {
  const moves = new Map<string, Point>()
  const sizes = new Map<string, Size>()
  const measured: Record<string, Size> = {}
  const removed = new Set<string>()
  for (const c of changes) {
    if (c.type === 'position' && c.position) moves.set(c.id, c.position)
    else if (c.type === 'remove') removed.add(c.id)
    else if (c.type === 'dimensions' && c.dimensions) {
      if (c.setAttributes) sizes.set(c.id, c.dimensions)
      else measured[c.id] = c.dimensions
    }
  }
  return { moves, sizes, measured, removed }
}

// Sizes of the nodes as drawn, kept so that lines can be laid out before React Flow measures again.
export function useMeasured() {
  const [dims, setDims] = useState<Record<string, Size>>({})
  const measure = useCallback((sizes: Record<string, Size>) => {
    if (!Object.keys(sizes).length) return
    setDims((prev) => {
      let next = prev
      for (const [id, d] of Object.entries(sizes)) {
        const o = prev[id]
        if (!o || o.width !== d.width || o.height !== d.height) {
          if (next === prev) next = { ...prev }
          next[id] = d
        }
      }
      return next
    })
  }, [])
  return [dims, measure] as const
}

// The grid every board snaps to.
export const GRID = 12
export const snap = (n: number) => Math.round(n / GRID) * GRID

// Puts what the board offers the shell (Shift+Space, Alt+Enter ...) on its handle while it is mounted; the latest functions are always called.
// What a kind's own tool put there already is kept.
export function useBoardApi(apiRef: MutableRefObject<BoardHandle | null>, api: BoardHandle) {
  const { zoomIn, zoomOut, fitView } = useReactFlow()
  // The view is the same on every board.
  const latest = useRef(api)
  latest.current = { zoomIn: () => zoomIn({ duration: 150 }), zoomOut: () => zoomOut({ duration: 150 }), fit: () => fitView({ padding: 0.1, maxZoom: 2, duration: 200 }), ...api }
  useEffect(() => {
    const calls = Object.fromEntries(
      // A function is called as it is now; a value (what the tidy panel offers) is passed as it is.
      Object.keys(latest.current).map((k) => [
        k,
        typeof latest.current[k as keyof BoardHandle] === 'function' ? (...args: unknown[]) => (latest.current[k as keyof BoardHandle] as ((...a: unknown[]) => unknown) | undefined)?.(...args) : latest.current[k as keyof BoardHandle],
      ]),
    )
    apiRef.current = { ...apiRef.current, ...calls }
    return () => {
      apiRef.current = null
    }
  }, [apiRef])
}

// A second click / tap on the same thing soon after the first (a double tap is hard to make on a tablet otherwise).
export function useDoubleTap(ms = 400) {
  const last = useRef({ id: '', t: 0 })
  return useCallback(
    (id: string) => {
      const now = Date.now()
      const twice = last.current.id === id && now - last.current.t < ms
      last.current = twice ? { id: '', t: 0 } : { id, t: now }
      return twice
    },
    [ms],
  )
}

// The icon bubble of a board: what it is for (`kind`, `id`), where it is on the stage (x, y) and, for one opened on an empty spot,
// where that is on the diagram (fx, fy: where something added from it goes).
export type QuickAt<K extends string> = { kind: K; id: string; x: number; y: number; fx: number; fy: number } | null

export function useQuick<K extends string>(stage: ReturnType<typeof useStage>) {
  const { screenToFlowPosition } = useReactFlow()
  const [quick, setQuick] = useState<QuickAt<K>>(null)
  // At a pointer position (client coordinates).
  const openAt = (kind: K, id: string, cx: number, cy: number) => {
    const f = screenToFlowPosition({ x: cx, y: cy })
    setQuick({ kind, id, ...stage.point(cx, cy), fx: f.x, fy: f.y })
  }
  // Above a node (`nodeId`, when the bubble's id is not the node's own, as for a memo).
  const openAbove = (kind: K, id: string, nodeId = id) => {
    const at = stage.aboveNode(nodeId)
    if (at) setQuick({ kind, id, ...at, fx: 0, fy: 0 })
  }
  // Above several nodes together.
  const openOver = (kind: K, ids: Iterable<string>) => {
    const at = stage.aboveNodes(ids)
    if (at) setQuick({ kind, id: '', ...at, fx: 0, fy: 0 })
  }
  // In the middle of the stage (the ＋ button, Alt+Enter).
  const openMiddle = (kind: K) => {
    const c = stage.center()
    if (c) openAt(kind, '', c.x, c.y)
  }
  // The middle of the stage, as a place on the diagram (where a memo made with the key goes).
  const middle = () => {
    const c = stage.center()
    return c ? screenToFlowPosition({ x: c.x, y: c.y }) : null
  }
  return { quick, setQuick, openAt, openAbove, openOver, openMiddle, middle }
}

// Positions on the board's stage (the element holding React Flow), for icon bubbles.
export function useStage(wrap: RefObject<HTMLElement | null>) {
  const { screenToFlowPosition, flowToScreenPosition, setCenter, getZoom } = useReactFlow()
  const rect = () => wrap.current?.getBoundingClientRect()
  return {
    // The middle of the stage (client coordinates): where a panel opened by a key or a button goes.
    center: (): Point | null => {
      const r = rect()
      return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
    },
    // A node chosen from the keyboard: brought into view when it lies outside the stage, and given the focus as a click would
    // (so that the arrow keys move it). `box` is where it lies on the diagram.
    reveal: (nodeId: string, box: { x: number; y: number; width: number; height: number }) => {
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`.react-flow__node[data-id="${CSS.escape(nodeId)}"]`)?.focus({ preventScroll: true }))
      const r = rect()
      if (!r) return
      const a = flowToScreenPosition({ x: box.x, y: box.y })
      const b = flowToScreenPosition({ x: box.x + box.width, y: box.y + box.height })
      if (a.x < r.left || a.y < r.top || b.x > r.right || b.y > r.bottom) setCenter(box.x + box.width / 2, box.y + box.height / 2, { zoom: getZoom(), duration: 200 })
    },
    // Where a new node of the given width goes when nothing says where: centred, a third down the visible area (diagram coordinates).
    newSpot: (width: number): Point => {
      const r = rect()
      return r ? screenToFlowPosition({ x: r.left + r.width / 2 - width / 2, y: r.top + r.height / 3 }) : { x: 0, y: 0 }
    },
    // A pointer position (client coordinates) on the stage.
    point: (clientX: number, clientY: number): Point => {
      const r = rect()
      return { x: clientX - (r?.left ?? 0), y: clientY - (r?.top ?? 0) }
    },
    // The middle of a node on the stage (where the grips of a line's ends are).
    nodeCenter: (nodeId: string): Point | null => {
      const r = document.querySelector(`.react-flow__node[data-id="${CSS.escape(nodeId)}"]`)?.getBoundingClientRect()
      const s = rect()
      return r && s ? { x: r.left + r.width / 2 - s.left, y: r.top + r.height / 2 - s.top } : null
    },
    // Where a bubble over a node starts: its top edge, a little in from the left.
    aboveNode: (nodeId: string): Point | null => {
      const node = document.querySelector(`.react-flow__node[data-id="${CSS.escape(nodeId)}"]`)?.getBoundingClientRect()
      const stage = rect()
      return node && stage ? { x: node.left - stage.left + 24, y: node.top - stage.top } : null
    },
    // The same over several nodes together.
    aboveNodes: (ids: Iterable<string>): Point | null => {
      const stage = rect()
      const b = stage && boundsOf(ids, stage)
      return b ? { x: b.x + 24, y: b.y } : null
    },
  }
}

const EMPTY: Set<string> = new Set()

// Several nodes selected at once (Shift+click, selection box), next to the board's own single selection.
// `single` is the id of the one selected node that can join a group; `selection` changes whenever the board's own
// selection does (any kind), which ends the group. `bar` shows / hides the group's icon bubble.
export function useGroupSelection(single: string | null, selection: unknown, bar: { show: () => void; hide: () => void }) {
  const [group, setGroup] = useState<Set<string>>(new Set())
  // Selection as of the latest change; React Flow can send several select changes before a re-render.
  const pick = useRef<Set<string>>(EMPTY)
  useEffect(() => {
    pick.current = group.size ? group : single ? new Set([single]) : EMPTY
  }, [group, single])

  // Applies React Flow's select changes; returns the new selection, or null when nothing changed.
  const applyChanges = (changes: NodeChange[], accept?: (id: string) => boolean): Set<string> | null => {
    const next = applySelectChanges(pick.current, changes, accept)
    if (next === pick.current) return null
    pick.current = next
    return next
  }

  const barRef = useRef(bar)
  useEffect(() => {
    barRef.current = bar
  })
  const groupKey = group.size >= 2 ? [...group].sort().join('|') : ''
  useEffect(() => {
    if (!groupKey) {
      barRef.current.hide()
      return
    }
    const t = setTimeout(() => barRef.current.show(), 60)
    return () => clearTimeout(t)
  }, [groupKey])
  // Any single selection made elsewhere (Tab, adding a node, ...) ends the group.
  useEffect(() => {
    if (selection && group.size) setGroup(new Set())
    // eslint-disable-next-line
  }, [selection])

  return { group, setGroup, applyChanges }
}

// Edits of the open diagram. `edit` is one undo step (`key` merges a run of edits, such as typing, into one);
// `editLive` is for changes while dragging, which become one step when the drag ends.
export function useDiagramEdit<D extends Diagram>(diagram: D, commit: Commit, live: (fn: (p: Project) => Project) => void) {
  const { id, type } = diagram
  const apply = useCallback((fn: (d: D) => D) => (p: Project) => ({ ...p, diagrams: p.diagrams.map((d) => (d.id === id && d.type === type ? fn(d as D) : d)) }), [id, type])
  const edit = useCallback((fn: (d: D) => D, key?: string) => commit(apply(fn), key), [commit, apply])
  const editLive = useCallback((fn: (d: D) => D) => live(apply(fn)), [live, apply])
  return { edit, editLive }
}

// Finger / pen taps on empty canvas: the browser does not always send a click for them, so the tap is read from
// pointer events. Spread `handlers` on the board's stage; `clicked()` tells onPaneClick that the tap was handled.
export function usePaneTap(onTap: (clientX: number, clientY: number) => void) {
  const start = useRef<{ x: number; y: number; t: number } | null>(null)
  const tappedAt = useRef(0)
  const far = (ev: { clientX: number; clientY: number }, s: { x: number; y: number }) => Math.hypot(ev.clientX - s.x, ev.clientY - s.y) > 10
  return {
    handlers: {
      down: (ev: ReactPointerEvent) => {
        start.current = null
        // Mouse clicks arrive as clicks; a second finger (pinch) is not a tap.
        if (ev.pointerType !== 'mouse' && ev.isPrimary && (ev.target as HTMLElement).classList.contains('react-flow__pane')) start.current = { x: ev.clientX, y: ev.clientY, t: Date.now() }
      },
      move: (ev: ReactPointerEvent) => {
        if (start.current && far(ev, start.current)) start.current = null
      },
      up: (ev: ReactPointerEvent) => {
        const s = start.current
        start.current = null
        if (s && Date.now() - s.t < 500 && !far(ev, s)) {
          tappedAt.current = Date.now()
          onTap(ev.clientX, ev.clientY)
        }
      },
      cancel: () => {
        start.current = null
      },
    },
    clicked: () => Date.now() - tappedAt.current < 400,
  }
}

// The box under a point of the screen. What lies on top may be an icon bubble or a label laid over the box,
// so everything under the point is looked through.
export function boxAt(x: number, y: number, selector: string): HTMLElement | null {
  for (const el of document.elementsFromPoint(x, y)) {
    const box = el.closest<HTMLElement>(selector)
    if (box) return box
  }
  return null
}

// Outlines the box a line being pulled would join (and no other); null clears it.
export function markDropTarget(el: Element | null) {
  document.querySelectorAll('.reconnect-over').forEach((n) => n !== el && n.classList.remove('reconnect-over'))
  el?.classList.add('reconnect-over')
}

// While a new line is pulled out of a box, the box under the pointer is outlined: releasing there joins them.
// `start` goes on onConnectStart (with the id of the box the line leaves), `end` on onConnectEnd.
export function useDropTarget(selector: string) {
  const stop = useRef<(() => void) | null>(null)
  const end = useCallback(() => {
    stop.current?.()
    stop.current = null
    markDropTarget(null)
  }, [])
  const start = useCallback(
    (fromId: string | null, self = false) => {
      end()
      const move = (ev: PointerEvent) => {
        const box = boxAt(ev.clientX, ev.clientY, selector)
        markDropTarget(box && (self || box.dataset.id !== fromId) ? box : null)
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', end)
      window.addEventListener('pointercancel', end)
      stop.current = () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', end)
        window.removeEventListener('pointercancel', end)
      }
    },
    [selector, end],
  )
  useEffect(() => end, [end])
  return { start, end }
}

// A short message at the foot of the board that goes away by itself (why a line could not be joined, say).
export function useToast(ms = 2200) {
  const [toast, setToast] = useState('')
  const timer = useRef(0)
  const flash = useCallback(
    (text: string) => {
      setToast(text)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => setToast(''), ms)
    },
    [ms],
  )
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return { toast, flash }
}
