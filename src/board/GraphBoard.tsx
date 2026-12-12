import type { TidyOptions } from '../diagrams/tidy'
import { tidierOf } from '../diagrams/tidyKinds'
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import {
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type ConnectionLineComponentProps,
  type Edge,
  type EdgeChange,
  type EdgeTypes,
  type Node,
  type NodeChange,
  type NodeTypes,
} from '@xyflow/react'
import { NoteTextProvider } from './noteText'
import { useBoardKeys, stepIndex } from './keys'
import { hasModifier, selectionFlowProps, useSelectMode, useTwoFingerNavigation } from './selection'
import {
  boxAt,
  snap,
  splitNodeChanges,
  useBoardApi,
  useDiagramEdit,
  useDoubleTap,
  useDropTarget,
  useGroupSelection,
  useMeasured,
  usePaneTap,
  useQuick,
  useStage,
  useToast,
  type QuickAt,
} from './useBoard'
import { FLOW_DEFAULTS, FlowBackdrop, viewportProps } from './flowDefaults'
import { isNoteNode, moveNotes, newLinkNote, newNote, noteIdOf, noteNode, noteNodeId, NoteBubble, pruneNotes, useNoteActions } from './notes'
import { IconBar, type IconItem } from './IconBar'
import { HOLD_ICONS, HoldBar, PaneHoldBar, useHold } from './hold'
import { EdgeGrips, type EdgeEnd } from './EdgeGrips'
import { useAlignItems } from './align'
import { tr } from '../i18n'
import { uid } from '../util'
import { FIND_ICON } from '../Tools'
import { AddButton, emptyHint, FindButton, ItemPicker } from './ItemPicker'
import type { Diagram, LineLook, LineShape, Project } from '../types'
import { LINE_SHAPES, SHAPE_ICON, SHAPE_LABEL, shapeOf } from './linePath'
import { withBend, withPoints, type LookData } from './BendHandle'
import type { BoardProps } from '../diagrams/types'

// The board of a diagram made of boxes joined by arrows (class diagram, activity diagram, ...): selection, dragging,
// adding and growing boxes, drawing arrows, memos, icon bubbles and edit panels. What is particular to a kind
// (its boxes, its arrows, what can be added) is described by a GraphSpec; `graphBoard(spec)` makes the board.

type Size = { width: number; height: number }
type Point = { x: number; y: number }
export type GraphNode = { id: string; x: number; y: number }
export type GraphEdge = { id: string; from: string; to: string }
export type GraphFrame = { id: string; x: number; y: number; w: number; h: number }

// An icon that adds a new box beside the selected one and joins them.
export interface GraphGrow<N> {
  key: string
  label: string
  icon: string
  // Kind of the new box.
  kind: string
  // Where it goes (diagram coordinates), given the selected box, its size and how many arrows already leave it.
  place: (src: N, size: Size, siblings: number) => Point
  // When the spot is taken, the new box moves on by this much until it is free.
  step: Point
  // The arrow runs from the selected box to the new one (`out`) or the other way (`in`); `how` is passed to makeEdge.
  // (`none`: no arrow, the new box only lies beside it.)
  arrow: 'out' | 'in' | 'none'
  how?: string
}

export interface NodePanelProps<N> {
  node: N
  set: (patch: Partial<N>, key?: string) => void
  onDelete: () => void
  onClose: () => void
  project: Project
  diagram: Diagram
  openDiagram: (id: string) => void
  // Changes the diagram itself (what is common to its boxes).
  edit: (fn: (d: any) => any) => void
}
export interface ToolsProps<D, N> {
  apiRef: BoardProps<any>['apiRef']
  diagram: D
  nodes: N[]
  // Selects a box and brings it to the middle of the view.
  reveal: (id: string) => void
  edit: (fn: (d: D) => D) => void
}

export interface EdgePanelProps<E> {
  edge: E
  from: string
  to: string
  set: (patch: Partial<E>, key?: string) => void
  diagram: Diagram
  onSwap: () => void
  // Moves the arrow one place up / down among the arrows (their order is the diagram's, e.g. the order of messages).
  onMove: (delta: -1 | 1) => void
  onDelete: () => void
  onClose: () => void
}

export interface FramePanelProps<F> {
  frame: F
  set: (patch: Partial<F>, key?: string) => void
  onDelete: () => void
  onClose: () => void
}

// Frames: resizable boxes behind the others (swimlanes, system boundaries), which can carry the boxes inside them along when dragged.
export interface GraphFrames<N extends GraphNode, F extends GraphFrame> {
  // Where the diagram keeps them, and the React Flow type that draws them (also in `nodeTypes`).
  key: string
  type: string
  rfNode: (f: F, o: { selected: boolean; onResizeStart: () => void }) => Node
  // A new frame; `existing` are the diagram's frames, `at` the spot that was asked for.
  make: (existing: F[], at: Point) => F
  // The icon of the add menu.
  paneKind: { kind: string; label: string; icon: string }
  // Whether the box `n`, of size `size`, lies in the frame (and so moves with it).
  carries: (f: F, n: N, size: Size) => boolean
  // Pulls a frame that is being moved or resized (`f`, as it would be) to its neighbours, like a magnet; returns the adjusted geometry.
  snap?: (f: F, others: F[], how: 'move' | 'resize') => Partial<F>
  Panel: ComponentType<FramePanelProps<F>>
}

// Boxes that can hold other boxes (a node of a deployment diagram that has been given a size): the boxes whose centre lies inside
// move with it. `size` is undefined for a box that is not a container; `resized` is what resizing one changes.
export interface GraphContainers<N> {
  size: (n: N) => Size | undefined
  resized: (n: N, s: Size) => Partial<N>
}

export interface GraphSpec<N extends GraphNode, E extends GraphEdge, F extends GraphFrame = GraphFrame> {
  frames?: GraphFrames<N, F>
  containers?: GraphContainers<N>
  // Where a box that was dragged comes to rest, besides where it was dropped (a commit snaps to the line of its branch).
  settle?: (n: N, all: N[]) => Partial<N>
  // The diagram a double click on this box goes to (when it has one; otherwise the double click opens the editor).
  opens?: (n: N) => string | undefined
  // Where the diagram keeps its boxes and arrows (keys of the diagram object).
  nodesKey: string
  edgesKey: string
  // React Flow types of its boxes and arrows, the type of the lines from memos to them, and the components that draw them.
  nodeType: string
  edgeType: string
  noteEdgeType: string
  nodeTypes: NodeTypes
  edgeTypes: EdgeTypes
  rfNode: (
    n: N,
    o: {
      selected: boolean
      measured?: Size
      dims: Record<string, Size>
      edges: E[]
      nodes: N[]
      checkpoint: () => void
      project: Project
      diagram: Diagram
      edit: (fn: (d: any) => any) => void
      choose: (id: string) => void
    },
  ) => Node
  // `index` is the place of the arrow among all arrows.
  rfEdge: (e: E, from: N, to: N, selected: boolean, index: number, diagram: Diagram, edit: (fn: (d: any) => any, key?: string) => void) => Edge
  // Whether an arrow may start and end at the same box.
  selfLoops?: boolean
  // Boxes kept out of sight (they stay in the data); the arrows and memo lines that touch them go too.
  hidden?: (nodes: N[], edges: E[]) => Set<string>
  // A tool of the diagram's own (a finder, say): it puts `openTool` on `apiRef` for a button in the header bar.
  // Puts the boxes in order (the header's tidy button): gives the diagram back with the boxes moved.
  Tools?: ComponentType<ToolsProps<any, N>>
  // The magnifier at the top right opens the tool above (`openTool`) instead of the plain list of boxes by name.
  findIsTool?: boolean
  // The boxes are shared by the project's diagrams of this kind (a class on several class diagrams): the finder then lists all of them, to place here or delete from the project.
  shared?: {
    list: (project: Project) => { id: string; name: string; sub?: string; kind?: string; diagrams: string[] }[]
    place: (project: Project, diagramId: string, id: string, at: Point) => Project
    purge: (project: Project, id: string) => Project
  }
  // For a diagram whose arrows lie in list order from top to bottom: the place in the list for a height on the canvas
  // (`headBottom` is where the starting box ends). A new arrow is put there, and dragging an arrow up or down moves it there.
  slotAt?: (y: number, headBottom: number, diagram: any) => number
  // Kind of a box, handed to the memo lines so they can end on its outline.
  kindOf?: (n: N) => string
  // Size of a box before the browser has measured it, and the width used to centre a new one.
  size: Size
  // `existing` are the diagram's boxes, for numbering the new one.
  makeNode: (kind: string, existing: N[], x: number, y: number) => N
  // `nodes` are the boxes it will join (the new one included), for a kind that decides the arrow's type or direction by what it joins.
  makeEdge: (from: string, to: string, how: string | undefined, nodes: N[]) => E
  // Whether an arrow may be drawn by hand from `from` to `to`.
  canConnect: (edges: E[], from: string, to: string) => boolean
  // Extra fields for an arrow made (or, with `current`, moved) between these boxes: the mind map makes a relation line where a branch is not allowed.
  connectAs?: (edges: E[], from: string, to: string, current?: E, nodes?: N[]) => Partial<E>
  // The dots on the ends of a chosen arrow, to move an end to another box (the timing diagram has its own).
  edgeGrips?: boolean
  // What swapping the ends of an arrow changes.
  swap: (e: E) => Partial<E>
  // Something drawn over the canvas in flow coordinates (the sequence diagram's combined fragments); it edits the diagram itself.
  Overlay?: ComponentType<{ project: Project; openDiagram: (id: string) => void; diagram: any; nodes: N[]; edges: E[]; dims: Record<string, Size>; edit: (fn: (d: any) => any) => void }>
  // Wrapping chosen arrows in something (a combined fragment): one icon that offers the choices.
  groupWrap?: { label: string; icon: string; choices: { key: string; label: string; icon: string }[]; apply: (d: any, ids: string[], choice: string) => any }
  // Called with every change of boxes and arrows, to keep what refers to them in order (fragments whose messages were removed).
  afterData?: (before: any, after: any) => any
  // Kinds of arrow to switch between from the icons that show when arrows are chosen (e.g. sync / async / return).
  edgeKinds?: { key: string; label: string; icon: string; patch: Partial<E> }[]
  // The lines can be straight, curved or right-angled (chosen per line from its icons), and bent with the handle in the middle of a chosen one.
  // The edge component reads `data.look` (see BendHandle.tsx); the arrows keep `shape`, `curveBend` and `elbowBend` (LineLook).
  lineShapes?: boolean
  // The icons of the add menu on an empty spot, and those beside a selected box.
  paneKinds: { kind: string; label: string; icon: string }[]
  grows: (n: N) => GraphGrow<N>[]
  // More icons beside a chosen box (only those that apply to it now); `edit` changes the diagram.
  // Icons for several chosen boxes together (beside removing them).
  groupActions?: (ids: string[], o: { diagram: any; edit: (fn: (d: any) => any) => void }) => { key: string; label: string; icon: string; run: () => void }[]
  // The box's own icons, right after 編集 (a class's 属性を追加 / 操作を追加).
  // `project` / `commit` / `openDiagram` are for an icon that adds a diagram or goes to one.
  actions?: (
    n: N,
    o: { diagram: any; edit: (fn: (d: any) => any) => void; project: Project; commit: (fn: (p: Project) => Project, key?: string) => void; openDiagram: (id: string) => void },
  ) => { key: string; label: string; icon: string; run: () => void }[]
  // What differs in the copy made by 複製 (a class gets another name and new member ids); the copy has a new id and lies beside the original.
  // The Markdown written on a box (the detailed design) stays with the original.
  copyOf?: (n: N, o: { existing: N[] }) => Partial<N>
  // Whether a box has anything to edit (a start mark does not).
  editable: (n: N) => boolean
  name: (n: N) => string
  hint: string
  NodePanel: ComponentType<NodePanelProps<N>>
  EdgePanel: ComponentType<EdgePanelProps<E>>
}

const ICON = {
  edit: 'M4 20h4L19 9l-4-4L4 16z M13 7l4 4',
  memo: 'M4 4h16v12H10l-5 4v-4H4z',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1 M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  remove: 'M12 3a9 9 0 100 18 9 9 0 000-18z M8 12h8',
  trash: 'M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13',
  copy: 'M9 9h11v11H9z M5 15V4h11',
  up: 'M12 19V5 M5 12l7-7 7 7',
  down: 'M12 5v14 M5 12l7 7 7-7',
}

// Moves the chosen arrows one place up (-1) or down (1) in the list; they keep their order among themselves.
function shiftBlock<T extends { id: string }>(list: T[], ids: Set<string>, dir: -1 | 1): T[] {
  const out = [...list]
  const at = out.flatMap((e, i) => (ids.has(e.id) ? [i] : []))
  for (const i of dir < 0 ? at : [...at].reverse()) {
    const j = i + dir
    if (j >= 0 && j < out.length && !ids.has(out[j].id)) [out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

type Sel = { kind: 'node' | 'edge' | 'frame'; id: string } | null
type Quick = QuickAt<'node' | 'edge' | 'edges' | 'wrap' | 'pane' | 'group' | 'notelink' | 'note'>

export function graphBoard<D extends Diagram, N extends GraphNode, E extends GraphEdge, F extends GraphFrame = GraphFrame>(spec: GraphSpec<N, E, F>) {
  const { nodesKey, edgesKey } = spec
  const nodesOf = (d: D) => (d as unknown as Record<string, N[]>)[nodesKey]
  const edgesOf = (d: D) => (d as unknown as Record<string, E[]>)[edgesKey]
  const framesOf = (d: D) => (spec.frames ? (d as unknown as Record<string, F[]>)[spec.frames.key] : []) ?? []
  const withFrames = (d: D, frames: F[]): D => (spec.frames ? { ...d, [spec.frames.key]: frames } : d)
  const withData = (d: D, nodes: N[], edges: E[]): D => {
    const next = { ...d, [nodesKey]: nodes, [edgesKey]: edges }
    return spec.afterData ? spec.afterData(d, next) : next
  }
  const dropNotes = (d: D, ids: Set<string>): D => ({ ...d, notes: pruneNotes(d.notes, ids) })

  // The diagram without the given boxes, the arrows that end at them and the memo lines / memos that pointed at them.
  const without = (d: D, ids: Set<string>, noteIds: Set<string> = new Set()): D => {
    const gone = new Set(ids)
    edgesOf(d).forEach((e) => (ids.has(e.from) || ids.has(e.to)) && gone.add(e.id))
    const kept = dropNotes(d, gone)
    return {
      ...withData(
        kept,
        nodesOf(d).filter((n) => !ids.has(n.id)),
        edgesOf(d).filter((e) => !gone.has(e.id)),
      ),
      notes: kept.notes.filter((n) => !noteIds.has(n.id)),
    }
  }

  function Board({ project, diagram, commit, live, checkpoint, prefs, viewports, apiRef, openDiagram }: BoardProps<D>) {
    const [finder, setFinder] = useState(false)
    const { screenToFlowPosition, setCenter, getZoom } = useReactFlow()
    const wrap = useRef<HTMLDivElement>(null)
    const stage = useStage(wrap)
    const boxes = `.react-flow__node-${spec.nodeType}`
    const dropTarget = useDropTarget(boxes)
    const { toast, flash } = useToast()
    const [sel, setSel] = useState<Sel>(null)
    // Arrows chosen together with Shift (sequence diagram): they move up and down as a block.
    const [edgeGroup, setEdgeGroup] = useState<Set<string>>(new Set())
    const edgeGroupRef = useRef(edgeGroup)
    useEffect(() => {
      edgeGroupRef.current = edgeGroup
    }, [edgeGroup])
    // Choosing anything else ends it.
    const marqueeAt = useRef(0)
    useEffect(() => {
      if (sel && edgeGroupRef.current.size && Date.now() - marqueeAt.current > 500) setEdgeGroup(new Set())
    }, [sel])
    const { quick, setQuick, openAt: openQuick, openAbove, openOver, openMiddle, middle } = useQuick<NonNullable<Quick>['kind']>(stage)
    // A press held on an object opens a bar of its own (deleting it for good), apart from the icons one tap shows.
    const { hold, setHold, openOn, handlers: held } = useHold(stage.point)
    useEffect(() => {
      if (hold) setQuick(null)
    }, [hold, setQuick])
    const { group, setGroup, applyChanges } = useGroupSelection(sel?.kind === 'node' ? sel.id : null, sel, {
      show: () => showGroupBar(),
      hide: () => setQuick((q) => (q?.kind === 'group' ? null : q)),
    })
    const [open, setOpen] = useState(false)
    // A box added to or taken from the chosen ones by a mark on the box itself (the rows of a list).
    const chooseRow = (id: string) => {
      const cur = group.size ? new Set(group) : sel?.kind === 'node' ? new Set([sel.id]) : new Set<string>()
      if (!cur.delete(id)) cur.add(id)
      if (cur.size >= 2) {
        setGroup(cur)
        setSel(null)
        setOpen(false)
        setQuick(null)
      } else {
        setGroup(new Set())
        const only = [...cur][0]
        setSel(only ? { kind: 'node', id: only } : null)
      }
    }
    const [dims, measure] = useMeasured()
    const isDouble = useDoubleTap()
    const [noteSel, setNoteSel] = useState<string | null>(null)

    const nodes = nodesOf(diagram)
    const edges = edgesOf(diagram)
    const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes])
    // Selects a box and brings it to the middle of the view.
    const reveal = (id: string) => {
      const n = nodeMap.get(id)
      if (!n) return
      setSel({ kind: 'node', id })
      setCenter(n.x + (dims[id]?.width ?? spec.size.width) / 2, n.y + (dims[id]?.height ?? spec.size.height) / 2, { zoom: Math.max(getZoom(), 0.8), duration: 300 })
    }
    const { edit: editDiagram, editLive } = useDiagramEdit(diagram, commit, live)
    const noteActions = useNoteActions(editDiagram)

    const frames = framesOf(diagram)
    const hid = useMemo(() => spec.hidden?.(nodes, edges) ?? new Set<string>(), [nodes, edges])
    const rfNodes = useMemo<Node[]>(
      () => [
        ...(spec.frames ? frames.map((f) => spec.frames!.rfNode(f, { selected: sel?.id === f.id, onResizeStart: checkpoint })) : []),
        ...nodes
          .filter((n) => !hid.has(n.id))
          .map((n) => spec.rfNode(n, { selected: sel?.id === n.id || group.has(n.id), measured: dims[n.id], dims, edges, nodes, checkpoint, project, diagram, edit: editDiagram, choose: chooseRow })),
        ...diagram.notes.map((n) =>
          noteNode(n, { selected: group.has(noteNodeId(n.id)) || noteSel === n.id, actions: noteActions, onResizeStart: checkpoint, handleClass: 'uc-handle', measured: dims[noteNodeId(n.id)] }),
        ),
      ],
      [frames, nodes, hid, edges, project, diagram, sel, group, noteSel, dims, checkpoint, noteActions, editDiagram],
    )

    const rfEdges = useMemo<Edge[]>(
      () =>
        edges.flatMap<Edge>((e) => {
          const a = nodeMap.get(e.from)
          const b = nodeMap.get(e.to)
          if (!a || !b || hid.has(a.id) || hid.has(b.id)) return []
          const rf = spec.rfEdge(e, a, b, sel?.id === e.id || edgeGroup.has(e.id), edges.indexOf(e), diagram, editDiagram)
          if (!spec.lineShapes) return [rf]
          const l = e as E & LineLook
          const look: LookData = {
            shape: l.shape,
            curveBend: l.curveBend,
            elbowBend: l.elbowBend,
            elbowAxis: l.elbowAxis,
            points: l.points,
            onPoints: (pts) =>
              editDiagram(
                (d) =>
                  withData(
                    d,
                    nodesOf(d),
                    edgesOf(d).map((x) => (x.id === e.id ? withPoints(x as E & LineLook, pts) : x)),
                  ),
                `pts:${e.id}`,
              ),
            onBend: (shape: LineShape, v: number | undefined, axis?: 'h' | 'v' | null) =>
              editDiagram(
                (d) =>
                  withData(
                    d,
                    nodesOf(d),
                    edgesOf(d).map((x) => (x.id === e.id ? withBend(x as E & LineLook, shape, v, axis) : x)),
                  ),
                `bend:${e.id}`,
              ),
          }
          return [{ ...rf, data: { ...rf.data, look } }]
        }),
      [edges, nodeMap, sel, hid, edgeGroup, diagram, editDiagram],
    )

    const noteLinks = useMemo<Edge[]>(
      () =>
        diagram.notes.flatMap<Edge>((n) =>
          n.targets.flatMap<Edge>((tid) => {
            const base = { id: `nl:${n.id}:${tid}`, source: noteNodeId(n.id), type: spec.noteEdgeType, selectable: false, focusable: false, deletable: false }
            const ids = { noteId: n.id, targetId: tid }
            const node = nodeMap.get(tid)
            if (hid.has(tid)) return []
            if (node) return [{ ...base, target: tid, data: { ...ids, kind: 'node', targetKind: spec.kindOf?.(node) } }]
            const e = edges.find((x) => x.id === tid)
            const a = e && nodeMap.get(e.from)
            return e && a && nodeMap.has(e.to) ? [{ ...base, target: e.from, data: { ...ids, kind: 'link', targetKind: spec.kindOf?.(a), relTo: e.to, index: edges.indexOf(e) } }] : []
          }),
        ),
      [diagram.notes, edges, nodeMap, hid],
    )
    const allEdges = useMemo(() => [...rfEdges, ...noteLinks], [rfEdges, noteLinks])

    // The box being dragged (set while the pointer holds it).
    const dragging = useRef<string | null>(null)

    const onNodesChange = useCallback(
      (changes: NodeChange[]) => {
        const split = splitNodeChanges(changes)
        const { sizes, measured, removed } = split
        let { moves } = split
        // A swimlane or container that was selected earlier is still "selected" when a box inside it is grabbed, and React Flow
        // would move it too. Unless several boxes are selected on purpose, only the box being dragged moves.
        if (dragging.current && group.size < 2 && moves.size > 1) moves = new Map([...moves].filter(([id]) => id === dragging.current))
        if (moves.size || sizes.size)
          editLive((d) => {
            // A frame that is dragged takes the boxes inside it along.
            const carried = new Map<string, Point>()
            // Where each frame that changes ends up (after snapping to the others).
            const landed = new Map<string, F>()
            for (const f of framesOf(d)) {
              const m = moves.get(f.id)
              const sz = sizes.get(f.id)
              if (!m && !sz) continue
              const next = { ...f, ...(m ?? {}), w: sz?.width ?? f.w, h: sz?.height ?? f.h }
              landed.set(
                f.id,
                spec.frames?.snap
                  ? {
                      ...next,
                      ...spec.frames.snap(
                        next,
                        framesOf(d).filter((o) => o.id !== f.id),
                        sz ? 'resize' : 'move',
                      ),
                    }
                  : next,
              )
            }
            for (const f of framesOf(d)) {
              const to = landed.get(f.id)
              if (!to || !moves.has(f.id) || sizes.has(f.id) || !spec.frames) continue
              for (const n of nodesOf(d)) if (!moves.has(n.id) && spec.frames.carries(f, n, dims[n.id] ?? spec.size)) carried.set(n.id, { x: n.x + to.x - f.x, y: n.y + to.y - f.y })
            }
            // A container that is dragged (not resized) takes the boxes inside it along, those that hold others included.
            if (spec.containers)
              for (const c of nodesOf(d)) {
                const m = moves.get(c.id)
                const box = spec.containers.size(c)
                if (!m || !box || sizes.has(c.id)) continue
                for (const n of nodesOf(d)) {
                  if (n.id === c.id || moves.has(n.id)) continue
                  const s = spec.containers.size(n) ?? dims[n.id] ?? spec.size
                  // Only what is smaller than the container belongs to it (a small box that happens to cover a larger one's centre does not carry it).
                  if (s.width * s.height >= box.width * box.height) continue
                  const cx = n.x + s.width / 2
                  const cy = n.y + s.height / 2
                  if (cx >= c.x && cx <= c.x + box.width && cy >= c.y && cy <= c.y + box.height) carried.set(n.id, { x: n.x + m.x - c.x, y: n.y + m.y - c.y })
                }
              }
            const placed = withData(
              d,
              nodesOf(d).map((n) => {
                const m = moves.get(n.id) ?? carried.get(n.id)
                const sz = sizes.get(n.id)
                const own = moves.get(n.id)
                const dropped = m ? { ...n, x: m.x, y: m.y } : n
                const moved = own && spec.settle ? { ...dropped, ...spec.settle(dropped, nodesOf(d)) } : dropped
                return sz && spec.containers ? { ...moved, ...spec.containers.resized(moved, sz) } : moved
              }),
              edgesOf(d),
            )
            return {
              ...withFrames(
                placed,
                framesOf(d).map((f) => landed.get(f.id) ?? f),
              ),
              notes: moveNotes(d.notes, moves, sizes),
            }
          })
        // One box stays in `sel`; two or more (with memos) become the group.
        const next = applyChanges(changes, (id) => isNoteNode(id) || nodeMap.has(id))
        if (next) {
          if (next.size >= 2) {
            setGroup(next)
            setSel(null)
            setOpen(false)
            setQuick(null)
          } else {
            setGroup(new Set())
            const only = [...next][0]
            setSel(only && nodeMap.has(only) ? { kind: 'node', id: only } : null)
            setNoteSel(only && isNoteNode(only) ? noteIdOf(only) : null)
          }
        }
        if (removed.size) {
          editDiagram((d) => {
            const kept = without(d, new Set([...removed].filter((id) => !isNoteNode(id))), new Set([...removed].filter(isNoteNode).map(noteIdOf)))
            return withFrames(
              kept,
              framesOf(kept).filter((f) => !removed.has(f.id)),
            )
          })
          setSel(null)
          setGroup(new Set())
          setOpen(false)
        }
        measure(measured)
      },
      [editLive, editDiagram, nodeMap, applyChanges, setGroup, measure, dims, group],
    )

    const onEdgesChange = useCallback(
      (changes: EdgeChange[]) => {
        const removed = new Set(changes.filter((c) => c.type === 'remove').map((c) => c.id))
        if (removed.size) {
          editDiagram((d) =>
            withData(
              dropNotes(d, removed),
              nodesOf(d),
              edgesOf(d).filter((e) => !removed.has(e.id)),
            ),
          )
          setSel(null)
        }
      },
      [editDiagram],
    )

    // Where on the canvas a drag from a box began (for `slotAt`).
    const connectFrom = useRef<number | null>(null)
    // While an arrow is pulled out of a lifeline (slotAt boards), the preview runs level from the height where it was taken,
    // not from the box at the top of the line.
    const LevelLine = useCallback(({ fromX, fromY, toX }: ConnectionLineComponentProps) => {
      const y = connectFrom.current ?? fromY
      const dir = Math.sign(toX - fromX) || 1
      return (
        <g>
          <path className="react-flow__connection-path" d={`M${fromX},${y} H${toX}`} fill="none" />
          <path className="react-flow__connection-path" d={`M${toX - dir * 9},${y - 5} L${toX},${y} L${toX - dir * 9},${y + 5}`} fill="none" />
        </g>
      )
    }, [])
    const connectPt = useRef<{ x: number; y: number } | null>(null)
    const slotFor = (id: string, y: number, count: number) => {
      const n = nodeMap.get(id)
      if (!spec.slotAt || !n) return count
      return Math.max(0, Math.min(count, spec.slotAt(y, n.y + (dims[id]?.height ?? spec.size.height), diagram)))
    }

    const onConnect = useCallback(
      (c: Connection) => {
        if (!c.source || !c.target || (c.source === c.target && !spec.selfLoops) || !nodeMap.has(c.source) || !nodeMap.has(c.target)) return
        if (!spec.canConnect(edges, c.source, c.target)) return flash(tr('ここにはつなげません'))
        const edge = { ...spec.makeEdge(c.source, c.target, undefined, nodes), ...spec.connectAs?.(edges, c.source, c.target, undefined, nodes) }
        const at = connectFrom.current === null ? edges.length : slotFor(c.source, connectFrom.current, edges.length)
        editDiagram((d) => {
          const list = [...edgesOf(d)]
          list.splice(Math.min(at, list.length), 0, edge)
          return withData(d, nodesOf(d), list)
        })
        setSel({ kind: 'edge', id: edge.id })
      },
      [nodeMap, nodes, edges, editDiagram, dims, diagram, flash],
    )

    // Dragging an arrow up or down moves it to the place in the list that matches the height.
    const draggedAt = useRef(0)
    const dragEdge = useRef<{ id: string; x: number; y: number; moved: boolean } | null>(null)
    useEffect(() => {
      if (!spec.slotAt) return
      const move = (ev: PointerEvent) => {
        const g = dragEdge.current
        if (!g) return
        if (!g.moved && Math.hypot(ev.clientX - g.x, ev.clientY - g.y) < 6) return
        g.moved = true
        const y = screenToFlowPosition({ x: ev.clientX, y: ev.clientY }).y
        editDiagram((d) => {
          const list = [...edgesOf(d)]
          const i = list.findIndex((e) => e.id === g.id)
          const from = nodesOf(d).find((n) => n.id === (list[i] as { from?: string } | undefined)?.from)
          if (i < 0 || !from) return d
          const j = Math.max(0, Math.min(list.length - 1, spec.slotAt!(y, from.y + (dims[from.id]?.height ?? spec.size.height), d)))
          if (j === i) return d
          const chosen = edgeGroupRef.current
          if (chosen.has(g.id)) {
            // One of the chosen arrows: all of them move by as many places.
            let out = list
            for (let k = 0; k < Math.abs(j - i); k++) out = shiftBlock(out, chosen, j > i ? 1 : -1)
            return withData(d, nodesOf(d), out)
          }
          const [e] = list.splice(i, 1)
          list.splice(j, 0, e)
          return withData(d, nodesOf(d), list)
        }, `move:${g.id}`)
      }
      const up = () => {
        if (dragEdge.current?.moved) draggedAt.current = Date.now()
        dragEdge.current = null
      }
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      window.addEventListener('pointercancel', up)
      return () => {
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        window.removeEventListener('pointercancel', up)
      }
    }, [editDiagram, dims, screenToFlowPosition])

    // A box drawn with Shift (or in select mode) on the empty canvas also chooses the arrows it touches (sequence diagram);
    // React Flow itself only chooses boxes.
    const marquee = useRef<{ x: number; y: number } | null>(null)
    const selectMode = prefs.selectMode
    useSelectMode(selectMode)
    useTwoFingerNavigation(selectMode)
    useEffect(() => {
      if (!spec.slotAt) return
      const up = (ev: PointerEvent) => {
        const s = marquee.current
        marquee.current = null
        if (!s || Math.hypot(ev.clientX - s.x, ev.clientY - s.y) < 6) return
        const [x0, x1] = [Math.min(s.x, ev.clientX), Math.max(s.x, ev.clientX)]
        const [y0, y1] = [Math.min(s.y, ev.clientY), Math.max(s.y, ev.clientY)]
        const hit = [...document.querySelectorAll(`.react-flow__edge-${spec.edgeType}`)].flatMap((el) => {
          const r = el.querySelector('path.react-flow__edge-path')?.getBoundingClientRect()
          const id = el.getAttribute('data-id')
          return id && r && r.right >= x0 && r.left <= x1 && r.bottom >= y0 && r.top <= y1 ? [id] : []
        })
        marqueeAt.current = Date.now()
        // After React Flow has applied its own choice of boxes.
        setTimeout(() => {
          if (hit.length >= 2) {
            setSel(null)
            setEdgeGroup(new Set(hit))
            openQuick('edges', '', ev.clientX, ev.clientY)
          } else if (hit.length === 1) {
            setEdgeGroup(new Set())
            setSel({ kind: 'edge', id: hit[0] })
          } else setEdgeGroup(new Set())
        }, 0)
      }
      window.addEventListener('pointerup', up)
      return () => window.removeEventListener('pointerup', up)
      // eslint-disable-next-line
    }, [])

    const spot = (at?: Point) => {
      let { x, y } = at ?? stage.newSpot(spec.size.width)
      x = snap(x)
      y = snap(y)
      while (nodes.some((n) => Math.abs(n.x - x) < 24 && Math.abs(n.y - y) < 24)) {
        x += 24
        y += 24
      }
      return { x, y }
    }

    const addNode = (kind: string, at?: Point) => {
      const { x, y } = spot(at)
      const n = spec.makeNode(kind, nodes, x, y)
      editDiagram((d) => withData(d, [...nodesOf(d), n], edgesOf(d)))
      setSel({ kind: 'node', id: n.id })
    }

    const addFrame = (at: Point) => {
      if (!spec.frames) return
      const f = spec.frames.make(frames, { x: snap(at.x), y: snap(at.y) })
      editDiagram((d) => withFrames(d, [...framesOf(d), f]))
      setSel({ kind: 'frame', id: f.id })
    }
    const removeFrame = (id: string) => {
      editDiagram((d) =>
        withFrames(
          d,
          framesOf(d).filter((f) => f.id !== id),
        ),
      )
      setSel(null)
      setOpen(false)
    }
    const setFrame = (id: string) => (patch: Partial<F>, key?: string) =>
      editDiagram(
        (d) =>
          withFrames(
            d,
            framesOf(d).map((f) => (f.id === id ? { ...f, ...patch } : f)),
          ),
        key && `frame:${id}:${key}`,
      )

    const moveEdge = (id: string, delta: -1 | 1) =>
      editDiagram((d) => {
        const list = [...edgesOf(d)]
        const i = list.findIndex((e) => e.id === id)
        const j = i + delta
        if (i < 0 || j < 0 || j >= list.length) return d
        ;[list[i], list[j]] = [list[j], list[i]]
        return withData(d, nodesOf(d), list)
      })

    // Icons that give the chosen arrow(s) another kind; lit when all of them are of that kind.
    const kindItems = (ids: Set<string>): IconItem[] =>
      (spec.edgeKinds ?? []).map((k) => ({
        key: `kind-${k.key}`,
        label: k.label,
        path: k.icon,
        on: edges.filter((e) => ids.has(e.id)).every((e) => (Object.keys(k.patch) as (keyof E)[]).every((p) => e[p] === k.patch[p])),
        onClick: () =>
          editDiagram((d) =>
            withData(
              d,
              nodesOf(d),
              edgesOf(d).map((e) => (ids.has(e.id) ? { ...e, ...k.patch } : e)),
            ),
          ),
      }))
    // Straight, curved or right-angled: the icons of the chosen line(s); lit when all of them have that shape.
    const shapeItems = (ids: Set<string>): IconItem[] =>
      spec.lineShapes
        ? LINE_SHAPES.map((s) => ({
            key: `shape-${s}`,
            label: SHAPE_LABEL[s](),
            path: SHAPE_ICON[s],
            on: edges.filter((e) => ids.has(e.id)).every((e) => shapeOf((e as E & LineLook).shape) === s),
            onClick: () =>
              editDiagram((d) =>
                withData(
                  d,
                  nodesOf(d),
                  edgesOf(d).map((e) => (ids.has(e.id) ? { ...e, shape: s === 'straight' ? undefined : s } : e)),
                ),
              ),
          }))
        : []
    // The icon that opens the choices for wrapping the arrows; a choice wraps them (`wrapIds` keeps which ones for a single arrow).
    const wrapIds = useRef<string[]>([])
    const wrapItems = (ids: Set<string>): IconItem[] =>
      spec.groupWrap ? [{ key: 'wrap', label: spec.groupWrap.label, path: spec.groupWrap.icon, onClick: () => ((wrapIds.current = [...ids]), setQuick((q) => (q ? { ...q, kind: 'wrap' } : q))) }] : []
    const wrapChosen = (choice: string) => {
      if (!spec.groupWrap || !wrapIds.current.length) return
      const ids = wrapIds.current
      editDiagram((d) => spec.groupWrap!.apply(d, ids, choice))
      setEdgeGroup(new Set())
      setQuick(null)
    }
    const moveChosen = (dir: -1 | 1) => editDiagram((d) => withData(d, nodesOf(d), shiftBlock(edgesOf(d), edgeGroup, dir)))
    const removeChosen = () => {
      const ids = edgeGroup
      editDiagram((d) =>
        withData(
          dropNotes(d, ids),
          nodesOf(d),
          edgesOf(d).filter((e) => !ids.has(e.id)),
        ),
      )
      setEdgeGroup(new Set())
      setQuick(null)
    }

    const removeNode = (id: string) => {
      editDiagram((d) => without(d, new Set([id])))
      setSel(null)
      setQuick(null)
      setOpen(false)
    }
    // The boxes and memos chosen together, taken out of the project for good (a long press on one of them).
    const deleteGroup = () => {
      const ids = [...group]
      const boxIds = ids.filter((id) => !isNoteNode(id))
      const noteIds = new Set(ids.filter(isNoteNode).map(noteIdOf))
      if (spec.shared) {
        commit((p) => {
          const q = boxIds.reduce((acc, id) => spec.shared!.purge(acc, id), p)
          return noteIds.size ? { ...q, diagrams: q.diagrams.map((d) => (d.id === diagram.id ? ({ ...d, notes: d.notes.filter((n) => !noteIds.has(n.id)) } as Diagram) : d)) } : q
        })
      } else editDiagram((d) => without(d, new Set(boxIds), noteIds))
      setGroup(new Set())
      setSel(null)
      setQuick(null)
    }
    const removeEdge = (id: string) => {
      editDiagram((d) =>
        withData(
          dropNotes(d, new Set([id])),
          nodesOf(d),
          edgesOf(d).filter((e) => e.id !== id),
        ),
      )
      setSel(null)
      setQuick(null)
      setOpen(false)
    }
    const setNode = (id: string) => (patch: Partial<N>, key?: string) =>
      editDiagram(
        (d) =>
          withData(
            d,
            nodesOf(d).map((n) => (n.id === id ? { ...n, ...patch } : n)),
            edgesOf(d),
          ),
        key && `node:${id}:${key}`,
      )
    const setEdge = (id: string) => (patch: Partial<E>, key?: string) =>
      editDiagram(
        (d) =>
          withData(
            d,
            nodesOf(d),
            edgesOf(d).map((e) => (e.id === id ? { ...e, ...patch } : e)),
          ),
        key && `edge:${id}:${key}`,
      )

    // Moves one end of an arrow to another box (dropped from the dot at that end).
    const reconnect = (id: string, end: EdgeEnd, nodeId: string | null) => {
      const e = edges.find((x) => x.id === id)
      if (!e || e[end] === nodeId) return
      if (!nodeId || !nodeMap.has(nodeId)) return flash(tr('つなぎ先の上で離してください'))
      const from = end === 'from' ? nodeId : e.from
      const to = end === 'to' ? nodeId : e.to
      if (
        (from === to && !spec.selfLoops) ||
        !spec.canConnect(
          edges.filter((x) => x.id !== id),
          from,
          to,
        )
      )
        return flash(tr('ここにはつなげません'))
      editDiagram((d) =>
        withData(
          d,
          nodesOf(d),
          edgesOf(d).map((x) =>
            x.id === id
              ? {
                  ...x,
                  [end]: nodeId,
                  ...spec.connectAs?.(
                    edges.filter((o) => o.id !== id),
                    from,
                    to,
                    x,
                  ),
                }
              : x,
          ),
        ),
      )
    }
    const showNoteBar = (noteId: string) => openAbove('note', noteId, noteNodeId(noteId))
    // The panel of what can be added new, in the middle of the stage (the ＋ button, Alt+Enter).
    const openAdd = () => openMiddle('pane')
    const showQuickFor = (id: string) => openAbove('node', id)
    const showGroupBar = () => openOver('group', group)
    // What the board offers the shell: Shift+Space (the finder, or the kind's own tool), Alt+Enter, letting go of the chosen box.
    const tidier = tidierOf(diagram.type)
    useBoardApi(apiRef, {
      // How this kind is put in order comes from the one list (../diagrams/tidyKinds).
      ...(tidier
        ? {
            tidyMenu: tidier.menu,
            tidy: (o?: TidyOptions) => {
              // The sizes the screen measured (else the kind estimates them from the text).
              const sizes = new Map(Object.entries(dims).map(([id, s]) => [id, { w: s.width, h: s.height }]))
              editDiagram((d) => tidier.run(project, d, o, sizes) as any)
              setTimeout(() => apiRef.current?.fit?.(), 80)
            },
          }
        : {}),
      openPicker: () => (spec.findIsTool ? apiRef.current?.openTool?.() : setFinder((v) => !v)),
      openAdd,
      addMemo: () => {
        if (sel && sel.kind !== 'frame') return addNote(sel.id, notePos({ kind: sel.kind, id: sel.id, x: 0, y: 0, fx: 0, fy: 0 }))
        const at = middle()
        if (at) addNote(null, at)
      },
      removeChosen: (purge) => {
        if (group.size >= 2) return (purge ? deleteGroup() : removeGroup(), true)
        if (noteSel) return (noteActions.remove(noteSel), setNoteSel(null), true)
        if (!sel) return false
        if (sel.kind === 'edge') return (removeEdge(sel.id), true)
        if (sel.kind === 'frame') return (removeFrame(sel.id), true)
        if (purge && spec.shared) {
          commit((p) => spec.shared!.purge(p, sel.id))
          setSel(null)
        } else removeNode(sel.id)
        return true
      },
      deselect: () => {
        setSel(null)
        setGroup(new Set())
        setQuick(null)
      },
      select: (id) => {
        setSel({ kind: 'node', id })
        setGroup(new Set())
        stage.reveal(id, { x: nodeMap.get(id)?.x ?? 0, y: nodeMap.get(id)?.y ?? 0, ...sizeOf(id) })
      },
    })
    // Lines the chosen boxes and memos up (left, centre, right, top, bottom); the bubble follows them.
    const alignItems = useAlignItems(group, (moves) => {
      editDiagram((d) => ({
        ...withData(
          d,
          nodesOf(d).map((n) => (moves.has(n.id) ? { ...n, ...moves.get(n.id)! } : n)),
          edgesOf(d),
        ),
        notes: moveNotes(d.notes, moves, new Map()),
      }))
      setTimeout(showGroupBar, 60)
    })
    const removeGroup = () => {
      editDiagram((d) => without(d, new Set([...group].filter((id) => !isNoteNode(id))), new Set([...group].filter(isNoteNode).map(noteIdOf))))
      setGroup(new Set())
      setQuick(null)
    }

    const selId = sel?.kind === 'node' ? sel.id : null
    useEffect(() => {
      if (!selId || open) {
        setQuick((q) => (q?.kind === 'node' ? null : q))
        return
      }
      const t = setTimeout(() => showQuickFor(selId), 60)
      return () => clearTimeout(t)
      // eslint-disable-next-line
    }, [selId, open])

    const editable = (kind: 'node' | 'edge' | 'frame', id: string) => {
      if (kind !== 'node') return true
      const n = nodeMap.get(id)
      return !!n && spec.editable(n)
    }
    const openEdit = (kind: 'node' | 'edge' | 'frame', id: string) => {
      if (!editable(kind, id)) return
      setSel({ kind, id })
      setQuick(null)
      setOpen(true)
    }

    // Enter opens the editor of the chosen box; Tab / Shift+Tab choose the next / previous one (in the order they were made).
    useBoardKeys({
      enter: () => sel && openEdit(sel.kind, sel.id),
      // Space opens the bar a long press opens (a second Space closes it).
      space: () => {
        if (hold) return (setHold(null), true)
        if (!sel) return false
        if (sel.kind === 'edge') return openOn('edge', sel.id, spec.edgeType)
        return openOn('node', sel.id, sel.kind === 'frame' && spec.frames ? spec.frames.type : spec.nodeType)
      },
      tab: (step) => {
        const list = nodes.filter((n) => dims[n.id])
        if (!list.length) return false
        const next =
          list[
            stepIndex(
              list.length,
              list.findIndex((n) => sel?.kind === 'node' && n.id === sel.id),
              step,
            )
          ]
        setSel({ kind: 'node', id: next.id })
        setGroup(new Set())
        setOpen(false)
        stage.reveal(next.id, { x: next.x, y: next.y, ...sizeOf(next.id) })
        return true
      },
    })

    const paneTap = (x: number, y: number) => {
      setSel(null)
      setNoteSel(null)
      setGroup(new Set())
      setOpen(false)
      if (isDouble('pane')) openQuick('pane', '', x, y)
      else setQuick(null)
    }
    const paneTaps = usePaneTap(paneTap)

    const sizeOf = (id: string) => dims[id] ?? spec.size
    const near = (x: number, y: number) => nodes.some((n) => Math.abs(n.x - x) < spec.size.width * 0.7 && Math.abs(n.y - y) < spec.size.height * 0.9)

    // A copy of a box (not of its arrows, memos or Markdown), beside it; the colours go with it.
    const duplicate = (id: string) => {
      const n = nodeMap.get(id)
      if (!n) return
      let x = snap(n.x + 40)
      let y = snap(n.y + 40)
      while (near(x, y)) {
        x += 40
        y += 40
      }
      const copy = { ...n, id: uid(), x, y, ...spec.copyOf?.(n, { existing: nodes }) } as N
      editDiagram((d) => {
        const next = withData(d, [...nodesOf(d), copy], edgesOf(d))
        const style = d.styles?.[id]
        return style ? { ...next, styles: { ...d.styles, [copy.id]: style } } : next
      })
      setSel({ kind: 'node', id: copy.id })
      setQuick(null)
    }

    // Creates a box next to `srcId` and joins them with an arrow.
    const grow = (srcId: string, g: GraphGrow<N>) => {
      const src = nodeMap.get(srcId)
      if (!src) return
      // A container (a box that has been sized) takes the new box inside it, in the first free spot, and does not join them.
      const box = spec.containers?.size(src)
      if (box) {
        const w = spec.size.width
        const h = spec.size.height
        let spotIn: Point | undefined
        for (let y = src.y + 64; !spotIn && y + h <= src.y + box.height - 8; y += h + 24)
          for (let x = src.x + 16; !spotIn && x + w <= src.x + box.width - 8; x += w + 24) if (!near(snap(x), snap(y))) spotIn = { x: snap(x), y: snap(y) }
        const inner = spec.makeNode(g.kind, nodes, spotIn?.x ?? snap(src.x + 16), spotIn?.y ?? snap(src.y + 64))
        editDiagram((d) => withData(d, [...nodesOf(d), inner], edgesOf(d)))
        setSel({ kind: 'node', id: inner.id })
        setQuick(null)
        return
      }
      const at = g.place(src, sizeOf(srcId), edges.filter((e) => e.from === srcId).length)
      let x = snap(at.x)
      let y = snap(at.y)
      while (near(x, y)) {
        x += g.step.x
        y += g.step.y
      }
      const n = spec.makeNode(g.kind, nodes, x, y)
      const edge = g.arrow === 'none' ? null : g.arrow === 'out' ? spec.makeEdge(srcId, n.id, g.how, [...nodes, n]) : spec.makeEdge(n.id, srcId, g.how, [...nodes, n])
      editDiagram((d) => withData(d, [...nodesOf(d), n], edge ? [...edgesOf(d), edge] : edgesOf(d)))
      setSel({ kind: 'node', id: n.id })
      setQuick(null)
    }

    const addNote = (target: string | null, at: Point) => {
      noteActions.add(newNote(snap(at.x), snap(at.y), target))
      setQuick(null)
    }
    const addLink = (at: { x: number; y: number }) => {
      noteActions.add(newLinkNote(snap(at.x), snap(at.y)))
      setQuick(null)
    }
    const notePos = (q: NonNullable<Quick>) => {
      if (q.kind === 'pane') return { x: q.fx, y: q.fy }
      if (q.kind === 'edge') {
        const e = edges.find((x) => x.id === q.id)
        const a = nodeMap.get(e?.from ?? '')
        const b = nodeMap.get(e?.to ?? '')
        return { x: ((a?.x ?? 0) + (b?.x ?? 0)) / 2 + 60, y: ((a?.y ?? 0) + (b?.y ?? 0)) / 2 - 60 }
      }
      const n = nodeMap.get(q.id)
      return { x: (n?.x ?? 0) + sizeOf(q.id).width + 48, y: (n?.y ?? 0) - 30 }
    }

    const quickItems = (q: NonNullable<Quick>): IconItem[] => {
      const memo: IconItem = { key: 'memo', label: tr('メモ'), path: ICON.memo, onClick: () => addNote(q.kind === 'pane' ? null : q.id, notePos(q)) }
      const edit: IconItem = { key: 'edit', label: tr('編集'), path: ICON.edit, onClick: () => openEdit(q.kind === 'edge' ? 'edge' : 'node', q.id) }
      switch (q.kind) {
        case 'node': {
          const n = nodeMap.get(q.id)
          return [
            ...(editable('node', q.id) ? [edit] : []),
            ...(n ? (spec.actions?.(n, { diagram, edit: editDiagram, project, commit, openDiagram }) ?? []) : []).map<IconItem>((a) => ({ key: a.key, label: a.label, path: a.icon, onClick: a.run })),
            ...(n ? spec.grows(n) : []).map<IconItem>((g) => ({ key: g.key, label: g.label, path: g.icon, onClick: () => grow(q.id, g) })),
            { key: 'del', label: tr('削除'), path: ICON.trash, onClick: () => removeNode(q.id) },
          ]
        }
        case 'notelink':
          return [{ key: 'del', label: tr('点線を削除'), path: ICON.trash, onClick: () => (noteActions.unlink(...(q.id.split(':') as [string, string])), setQuick(null)) }]
        case 'edges':
          return [
            ...kindItems(edgeGroup),
            ...shapeItems(edgeGroup),
            ...wrapItems(edgeGroup),
            { key: 'up', label: tr('{size}件を上へ', { size: edgeGroup.size }), path: ICON.up, onClick: () => moveChosen(-1) },
            { key: 'down', label: tr('{size}件を下へ', { size: edgeGroup.size }), path: ICON.down, onClick: () => moveChosen(1) },
            { key: 'del', label: tr('{size}件を削除', { size: edgeGroup.size }), path: ICON.trash, onClick: removeChosen },
          ]
        case 'wrap':
          return [
            ...(spec.groupWrap?.choices ?? []).map<IconItem>((c) => ({ key: c.key, label: c.label, path: c.icon, onClick: () => wrapChosen(c.key) })),
            { key: 'back', label: tr('戻る'), path: ICON.up, onClick: () => setQuick({ ...q, kind: edgeGroup.size > 1 ? 'edges' : 'edge' }) },
          ]
        case 'edge':
          return [
            ...kindItems(new Set([q.id])),
            ...shapeItems(new Set([q.id])),
            ...wrapItems(new Set([q.id])),
            edit,
            { key: 'del', label: tr('削除'), path: ICON.trash, onClick: () => removeEdge(q.id) },
          ]
        default:
          return [
            ...spec.paneKinds.map<IconItem>((k) => ({ key: k.kind, label: k.label, path: k.icon, onClick: () => (addNode(k.kind, { x: q.fx, y: q.fy }), setQuick(null)) })),
            ...(spec.shared ? [{ key: 'pick', label: tr('既存から選ぶ'), path: FIND_ICON, onClick: () => (setQuick(null), setFinder(true)) }] : []),
            ...(spec.frames
              ? [{ key: spec.frames.paneKind.kind, label: spec.frames.paneKind.label, path: spec.frames.paneKind.icon, onClick: () => (addFrame({ x: q.fx, y: q.fy }), setQuick(null)) }]
              : []),
            memo,
            { key: 'link', label: tr('図間リンク'), path: ICON.link, onClick: () => addLink({ x: q.fx, y: q.fy }) },
          ]
      }
    }

    const node = sel?.kind === 'node' ? nodeMap.get(sel.id) : undefined
    const edge = sel?.kind === 'edge' ? edges.find((e) => e.id === sel.id) : undefined
    const frame = sel?.kind === 'frame' ? frames.find((f) => f.id === sel.id) : undefined
    const nameOf = (id: string) => {
      const n = nodeMap.get(id)
      return n ? spec.name(n) : ''
    }

    return (
      <div
        className="uc-stage"
        ref={wrap}
        // The text on a line (its number and name) counts as the line: a press on it is passed on as a click on the line itself.
        onClickCapture={(ev) => {
          held.click(ev)
          if (ev.isPropagationStopped()) return
          const id = (ev.target as Element).closest?.('.uc-link-label[data-edge]')?.getAttribute('data-edge')
          if (!id) return
          const hit = [...(wrap.current?.querySelectorAll('.react-flow__edge') ?? [])].find((el) => el.getAttribute('data-id') === id)
          if (!hit) return
          ev.stopPropagation()
          hit.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: ev.clientX, clientY: ev.clientY, shiftKey: ev.shiftKey, ctrlKey: ev.ctrlKey, metaKey: ev.metaKey }))
        }}
        onPointerDownCapture={(ev) => {
          paneTaps.handlers.down(ev)
          held.down(ev)
          const id = spec.slotAt && (ev.target as Element).closest?.(`.react-flow__edge-${spec.edgeType}`)?.getAttribute('data-id')
          dragEdge.current = id && !hasModifier(ev) ? { id, x: ev.clientX, y: ev.clientY, moved: false } : null
          marquee.current = spec.slotAt && (ev.shiftKey || selectMode) && (ev.target as Element).classList?.contains('react-flow__pane') ? { x: ev.clientX, y: ev.clientY } : null
        }}
        onPointerMoveCapture={(ev) => {
          paneTaps.handlers.move(ev)
          held.move(ev)
        }}
        onPointerUpCapture={(ev) => {
          held.up()
          paneTaps.handlers.up(ev)
        }}
        onPointerCancelCapture={() => {
          held.cancel()
          paneTaps.handlers.cancel()
        }}
      >
        <NoteTextProvider notes={diagram.notes}>
          <ReactFlow
            key={diagram.id}
            nodes={rfNodes}
            edges={allEdges}
            nodeTypes={spec.nodeTypes}
            edgeTypes={spec.edgeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            {...(spec.slotAt ? { connectionLineComponent: LevelLine } : {})}
            onConnectStart={(ev, c) => {
              dropTarget.start(c.nodeId, !!spec.selfLoops || !!spec.slotAt)
              const pt = 'touches' in ev ? ev.touches[0] : ev
              connectFrom.current = spec.slotAt ? screenToFlowPosition({ x: pt.clientX, y: pt.clientY }).y : null
              connectPt.current = { x: pt.clientX, y: pt.clientY }
            }}
            onConnectEnd={(ev, state) => {
              dropTarget.end()
              // Dragging from a memo's dot: whatever is dropped on gets a dotted line (as many as wanted).
              const from = state.fromNode?.id
              // A diagram whose boxes have long lines (sequence): React Flow only snaps to a handle's centre, so an arrow
              // dropped anywhere on a box or its line is joined here. A short drag back onto the same box is not a message to itself.
              if (spec.slotAt && from && !state.isValid && !from.startsWith('note:')) {
                const pt = 'changedTouches' in ev ? ev.changedTouches[0] : ev
                const to = document.elementFromPoint(pt.clientX, pt.clientY)?.closest(`.react-flow__node-${spec.nodeType}`)?.getAttribute('data-id')
                const start = connectPt.current
                const far = !start || Math.hypot(pt.clientX - start.x, pt.clientY - start.y) > 30
                if (to && (to !== from || far)) onConnect({ source: from, target: to, sourceHandle: null, targetHandle: null })
                return
              }
              const pt = 'changedTouches' in ev ? ev.changedTouches[0] : ev
              const box = boxAt(pt.clientX, pt.clientY, boxes)?.dataset.id
              // Dropped on a box's body instead of one of its dots: still an arrow (a dot-to-dot drop connected already).
              if (from && !from.startsWith('note:')) {
                if (!state.toHandle && box && box !== from) onConnect({ source: from, target: box, sourceHandle: null, targetHandle: null })
                return
              }
              if (!from?.startsWith('note:')) return
              const to = box ?? document.elementFromPoint(pt.clientX, pt.clientY)?.closest(`.react-flow__edge-${spec.edgeType}`)?.getAttribute('data-id')
              if (to) noteActions.link(noteIdOf(from), to)
            }}
            onNodeClick={(ev, n) => {
              if (hasModifier(ev)) return
              setGroup(new Set())
              if (n.type === 'note') {
                setNoteSel(n.id.slice(5))
                setSel(null)
                requestAnimationFrame(() => showNoteBar(n.id.slice(5)))
                return
              }
              setNoteSel(null)
              if (spec.frames && n.type === spec.frames.type) {
                setSel({ kind: 'frame', id: n.id })
                setQuick(null)
                if (isDouble(n.id)) openEdit('frame', n.id)
                return
              }
              setSel({ kind: 'node', id: n.id })
              if (isDouble(n.id)) {
                const to = spec.opens?.(nodes.find((x) => x.id === n.id) as N)
                if (to && project.diagrams.some((d) => d.id === to)) openDiagram(to)
                else openEdit('node', n.id)
              } else if (!open) setTimeout(() => showQuickFor(n.id), 0)
            }}
            onEdgeClick={(ev, e) => {
              if (e.type === spec.noteEdgeType && e.data) return openQuick('notelink', `${e.data.noteId}:${e.data.targetId}`, ev.clientX, ev.clientY)
              if (e.type !== spec.edgeType) return
              // Shift (or Ctrl / Cmd) + click on an arrow of a sequence diagram chooses several to move together.
              if (spec.slotAt && hasModifier(ev)) {
                const next = new Set(edgeGroup.size ? edgeGroup : sel?.kind === 'edge' ? [sel.id] : [])
                if (next.has(e.id)) next.delete(e.id)
                else next.add(e.id)
                setOpen(false)
                if (next.size < 2) {
                  setEdgeGroup(new Set())
                  setSel(next.size ? { kind: 'edge', id: [...next][0] } : null)
                  return setQuick(null)
                }
                setSel(null)
                setEdgeGroup(next)
                return openQuick('edges', '', ev.clientX, ev.clientY)
              }
              setEdgeGroup(new Set())
              setSel({ kind: 'edge', id: e.id })
              // One click shows the icons (a double tap is hard on a tablet), a double click opens the editor; as for boxes.
              if (isDouble(e.id)) return openEdit('edge', e.id)
              setOpen(false)
              if (Date.now() - draggedAt.current > 400) openQuick('edge', e.id, ev.clientX, ev.clientY)
            }}
            onPaneClick={(ev) => {
              if (edgeGroup.size) setEdgeGroup(new Set())
              if (paneTaps.clicked()) return
              paneTap(ev.clientX, ev.clientY)
            }}
            onMoveStart={() => setQuick(null)}
            onMoveEnd={(_, vp) => {
              viewports.current[diagram.id] = vp
              return group.size >= 2 ? requestAnimationFrame(() => showGroupBar()) : selId && !open && requestAnimationFrame(() => showQuickFor(selId))
            }}
            onNodeDragStop={(_, n) => {
              dragging.current = null
              if (group.size >= 2) requestAnimationFrame(() => showGroupBar())
              else if (n.type === spec.nodeType) requestAnimationFrame(() => showQuickFor(n.id))
            }}
            onNodeDragStart={(_, n) => {
              dragging.current = n.id
              checkpoint()
              setQuick(null)
              if (n.type === spec.nodeType && !group.has(n.id)) setSel({ kind: 'node', id: n.id })
              else if (spec.frames && n.type === spec.frames.type) setSel({ kind: 'frame', id: n.id })
            }}
            {...selectionFlowProps(prefs.selectMode)}
            {...FLOW_DEFAULTS}
            deleteKeyCode={['Backspace', 'Delete']}
            {...viewportProps(viewports, diagram.id)}
          >
            {spec.Overlay && <spec.Overlay project={project} openDiagram={openDiagram} diagram={diagram} nodes={nodes} edges={edges} dims={dims} edit={editDiagram} />}
            <FlowBackdrop />
          </ReactFlow>
        </NoteTextProvider>
        {spec.Tools && <spec.Tools apiRef={apiRef} diagram={diagram} nodes={nodes} edit={editDiagram} reveal={reveal} />}
        <AddButton onClick={openAdd} />
        {nodes.length > 0 && <FindButton label={tr('図の中を探す')} onClick={() => (spec.findIsTool ? apiRef.current?.openTool?.() : setFinder((v) => !v))} />}
        {finder && spec.shared && (
          <ItemPicker
            title={tr('図に追加・探す')}
            items={spec.shared.list(project).map((c) => ({
              id: c.id,
              name: c.name || tr('(無題)'),
              sub: c.sub,
              kind: c.kind,
              created: project.stamps?.[c.id]?.c,
              updated: project.stamps?.[c.id]?.u,
              note: c.diagrams.includes(diagram.id) ? tr('配置済み') : undefined,
            }))}
            usedIn={(id) => spec.shared!.list(project).find((c) => c.id === id)?.diagrams.length ?? 0}
            onDelete={(id) => {
              commit((p) => spec.shared!.purge(p, id))
              setSel(null)
            }}
            onPick={(id) => {
              setFinder(false)
              if (nodeMap.has(id)) return reveal(id)
              const at = spot()
              commit((p) => spec.shared!.place(p, diagram.id, id, at))
              setSel({ kind: 'node', id })
            }}
            onClose={() => setFinder(false)}
          />
        )}
        {finder && !spec.shared && (
          <ItemPicker
            title={tr('図の中を探す')}
            items={nodes.map((n) => ({ id: n.id, name: spec.name(n) || tr('(無題)') }))}
            onPick={(id) => {
              reveal(id)
              setFinder(false)
            }}
            onClose={() => setFinder(false)}
          />
        )}
        {spec.edgeGrips !== false && (
          <EdgeGrips
            stage={wrap}
            edgeId={edge?.id ?? null}
            centers={() => ({ from: edge ? stage.nodeCenter(edge.from) : null, to: edge ? stage.nodeCenter(edge.to) : null })}
            nodeSelector={boxes}
            onGrab={() => setQuick(null)}
            onMove={(end, nodeId) => edge && reconnect(edge.id, end, nodeId)}
          />
        )}
        {toast && (
          <div className="toast" role="status">
            {toast}
          </div>
        )}
        {nodes.length === 0 && frames.length === 0 && <div className="empty-hint">{emptyHint(!!spec.shared)}</div>}
        {quick?.kind === 'group' && (
          <IconBar
            x={quick.x}
            y={quick.y}
            onClose={() => setGroup(new Set())}
            paint={[...group]}
            items={[
              ...alignItems,
              ...(
                spec.groupActions?.(
                  [...group].filter((id) => !isNoteNode(id)),
                  { diagram, edit: editDiagram },
                ) ?? []
              ).map<IconItem>((a) => ({ key: a.key, label: a.label, path: a.icon, onClick: a.run })),
              { key: 'remove', label: tr('{size}件を図から外す', { size: group.size }), path: ICON.remove, onClick: removeGroup },
            ]}
          />
        )}
        {hold && !hold.node && !hold.edge && <PaneHoldBar key="pane" hold={hold} onClose={() => setHold(null)} />}
        {hold?.node && group.size >= 2 && group.has(hold.node.id) && (
          <HoldBar key="group" hold={hold} label={tr('{size}件を削除', { size: group.size })} paint={[...group]} onDelete={deleteGroup} onClose={() => setHold(null)} />
        )}
        {hold && (hold.node || hold.edge) && !(hold.node && group.size >= 2 && group.has(hold.node.id)) && (
          <HoldBar
            key={`${hold.node?.id ?? hold.edge?.id}`}
            hold={hold}
            label={tr('削除')}
            memo={
              hold.node?.type === 'note' || (hold.node && spec.frames && hold.node.type === spec.frames.type) || hold.edge?.type === spec.noteEdgeType
                ? undefined
                : () => addNote(hold.node?.id ?? hold.edge!.id, notePos({ kind: hold.node ? 'node' : 'edge', id: hold.node?.id ?? hold.edge!.id, x: 0, y: 0, fx: 0, fy: 0 } as NonNullable<Quick>))
            }
            docId={
              hold.node?.type === 'note' || (hold.node && spec.frames && hold.node.type === spec.frames.type) || hold.edge?.type === spec.noteEdgeType ? undefined : (hold.node?.id ?? hold.edge!.id)
            }
            extra={
              hold.node && hold.node.type !== 'note' && !(spec.frames && hold.node.type === spec.frames.type)
                ? [{ key: 'dup', label: tr('複製'), path: HOLD_ICONS.duplicate, onClick: () => duplicate(hold.node!.id) }]
                : undefined
            }
            paint={hold.node ? (hold.node.type === 'note' ? undefined : [hold.node.id]) : hold.edge!.type === spec.edgeType ? [hold.edge!.id] : undefined}
            line={!!hold.edge}
            onDelete={() => {
              const id = hold.node?.id ?? hold.edge!.id
              if (hold.node?.type === 'note') noteActions.remove(noteIdOf(id))
              else if (hold.node && spec.frames && hold.node.type === spec.frames.type) removeFrame(id)
              else if (hold.node && spec.shared) {
                commit((p) => spec.shared!.purge(p, id))
                setSel(null)
              } else if (hold.node) removeNode(id)
              else if (hold.edge!.type === spec.noteEdgeType) noteActions.unlink(...(id.slice(3).split(':') as [string, string]))
              else if (hold.edge!.type === spec.edgeType) removeEdge(id)
            }}
            onClose={() => setHold(null)}
          />
        )}
        {quick?.kind === 'note' && <NoteBubble x={quick.x} y={quick.y} note={diagram.notes.find((n) => n.id === quick.id)} actions={noteActions} onClose={() => setQuick(null)} />}
        {quick && quick.kind !== 'group' && quick.kind !== 'note' && (
          <IconBar
            x={quick.x}
            y={quick.y}
            items={quickItems(quick)}
            paint={quick.kind === 'node' ? [quick.id] : quick.kind === 'edge' ? [quick.id] : quick.kind === 'edges' ? [...edgeGroup] : undefined}
            line={quick.kind === 'edge' || quick.kind === 'edges'}
            noColor={quick.kind !== 'edges'}
            onClose={() => (setQuick(null), quick.kind === 'edges' && setEdgeGroup(new Set()))}
          />
        )}
        {open && node && (
          <spec.NodePanel
            key={node.id}
            node={node}
            set={setNode(node.id)}
            onDelete={() => removeNode(node.id)}
            onClose={() => setOpen(false)}
            project={project}
            diagram={diagram}
            openDiagram={openDiagram}
            edit={editDiagram}
          />
        )}
        {open && frame && spec.frames && <spec.frames.Panel key={frame.id} frame={frame} set={setFrame(frame.id)} onDelete={() => removeFrame(frame.id)} onClose={() => setOpen(false)} />}
        {open && edge && (
          <spec.EdgePanel
            key={edge.id}
            edge={edge}
            from={nameOf(edge.from)}
            to={nameOf(edge.to)}
            set={setEdge(edge.id)}
            diagram={diagram}
            onSwap={() => setEdge(edge.id)(spec.swap(edge))}
            onMove={(delta) => moveEdge(edge.id, delta)}
            onDelete={() => removeEdge(edge.id)}
            onClose={() => setOpen(false)}
          />
        )}
      </div>
    )
  }

  return function GraphBoard(props: BoardProps<D>) {
    return (
      <ReactFlowProvider>
        <Board {...props} />
      </ReactFlowProvider>
    )
  }
}
