import { NodeResizeControl, BaseEdge, EdgeLabelRenderer, Handle, Position, useInternalNode, type Edge, type EdgeProps, type InternalNode, type Node, type NodeProps } from '@xyflow/react'
import { labelAt, lookedLine, LookHandle, type LookData } from '../../board/BendHandle'
import type { ActivityFlow, ActivityKind, ActivityLane, ActivityNode } from '../../types'
import { tr } from '../../i18n'
import { KIND_NAME } from './model'
import { NoteLinkPath, NoteNode, type NoteRFNode } from '../../board/notes'

export type ActRFNode = Node<{ node: ActivityNode }, 'act'>
export type LaneRFNode = Node<{ lane: ActivityLane; onResizeStart: () => void }, 'lane'>
export type ActRFEdge = Edge<{ flow: ActivityFlow; fromKind: ActivityKind; toKind: ActivityKind; look?: LookData }, 'actflow'>
export type ActNoteLinkEdge = Edge<{ noteId: string; targetId: string; kind: 'node' | 'link'; targetKind: ActivityKind; relTo?: string }, 'actnotelink'>
export type ActAnyNode = ActRFNode | LaneRFNode | NoteRFNode

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left]

function ActNode({ data }: NodeProps<ActRFNode>) {
  const n = data.node
  return (
    <div className={`act act-${n.kind}${n.kind === 'bar' && n.vertical ? ' vertical' : ''}`} title={n.detail || undefined}>
      {SIDES.map((s) => (
        <Handle key={s} type="source" position={s} id={s} className="uc-handle" />
      ))}
      {n.kind === 'action' && <span>{n.label}</span>}
      {n.kind === 'decision' && (
        <>
          <svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
            <path d="M24 3L45 24 24 45 3 24z" />
          </svg>
          {n.label && <span className="act-cond">{n.label}</span>}
        </>
      )}
      {n.kind === 'object' && (
        <>
          {n.stereotype && <small>«{n.stereotype}»</small>}
          <b>{n.label || KIND_NAME('object')}</b>
          {n.state && <em>[{n.state}]</em>}
        </>
      )}
      {n.kind === 'end' && <i />}
    </div>
  )
}

// A swimlane: a band behind the nodes. Only its title (to move it) and its resize handles take the pointer.
function LaneNode({ data, selected }: NodeProps<LaneRFNode>) {
  return (
    <div className={`act-lane${selected ? ' sel' : ''}`}>
      {selected && (
        // The same grip as a memo's: the bottom-right corner only.
        <NodeResizeControl className="note-grip" position="bottom-right" minWidth={120} minHeight={160} onResizeStart={data.onResizeStart}>
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d="M11 4L4 11 M11 8L8 11" />
          </svg>
        </NodeResizeControl>
      )}
      <Handle type="source" position={Position.Top} isConnectable={false} className="note-handle" />
      <div className="act-lane-title">{data.lane.name || tr('(担当)')}</div>
    </div>
  )
}

type Box = { cx: number; cy: number; w: number; h: number }
const boxOf = (n: InternalNode): Box => {
  const w = n.measured.width ?? 120
  const h = n.measured.height ?? 40
  return { cx: n.internals.positionAbsolute.x + w / 2, cy: n.internals.positionAbsolute.y + h / 2, w, h }
}

// Point where the line from the centre of `b` towards (tx, ty) leaves the node's shape.
function edgePoint(b: Box, kind: ActivityKind, tx: number, ty: number) {
  const dx = tx - b.cx
  const dy = ty - b.cy
  if (!dx && !dy) return { x: b.cx, y: b.cy }
  let k: number
  if (kind === 'start' || kind === 'end') k = Math.min(b.w, b.h) / 2 / Math.hypot(dx, dy)
  else if (kind === 'decision') k = 1 / (Math.abs(dx) / (b.w / 2) + Math.abs(dy) / (b.h / 2))
  else k = 0.5 / Math.max(Math.abs(dx) / b.w, Math.abs(dy) / b.h)
  return { x: b.cx + dx * k, y: b.cy + dy * k }
}

function ActFlowEdge({ id, source, target, data, selected }: EdgeProps<ActRFEdge>) {
  const s = useInternalNode(source)
  const t = useInternalNode(target)
  if (!s || !t || !data) return null
  const a = boxOf(s)
  const b = boxOf(t)
  const p1 = edgePoint(a, data.fromKind, b.cx, b.cy)
  const p2 = edgePoint(b, data.toKind, a.cx, a.cy)
  const { shape, ln } = lookedLine(data.look, a, b, p1, p2, 8)
  const ang = ln.angle
  const tip = ln.end
  const back = (len: number, side: number) => ({ x: tip.x - Math.cos(ang) * len + Math.sin(ang) * side, y: tip.y - Math.sin(ang) * len - Math.cos(ang) * side })
  const l = back(10, 5)
  const r = back(10, -5)
  const guard = data.flow.guard.trim()
  return (
    <g className={`uc-link${selected ? ' sel' : ''}`}>
      <BaseEdge path={ln.d} interactionWidth={40} />
      <polygon className="head" points={`${tip.x},${tip.y} ${l.x},${l.y} ${r.x},${r.y}`} />
      <LookHandle look={data.look} shape={shape} selected={selected} a={a} b={b} p1={p1} p2={p2} at={ln.mid} />
      {guard && (
        <EdgeLabelRenderer>
          <div data-edge={id} className="uc-link-label" style={{ transform: `translate(-50%, -50%) translate(${labelAt(ln.mid, shape, selected).x}px, ${labelAt(ln.mid, shape, selected).y}px)` }}>
            [{guard}]
          </div>
        </EdgeLabelRenderer>
      )}
    </g>
  )
}

function ActNoteLink({ source, target, data }: EdgeProps<ActNoteLinkEdge>) {
  const n = useInternalNode(source)
  const t = useInternalNode(target)
  const t2 = useInternalNode(data?.relTo ?? target)
  if (!n || !t || !t2 || !data) return null
  const nb = boxOf(n)
  const tb = boxOf(t)
  let end: { x: number; y: number }
  let dot = false
  if (data.kind === 'link') {
    const b2 = boxOf(t2)
    const p1 = edgePoint(tb, data.targetKind, b2.cx, b2.cy)
    const p2 = edgePoint(b2, 'action', tb.cx, tb.cy)
    end = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }
    dot = true
  } else end = edgePoint(tb, data.targetKind, nb.cx, nb.cy)
  return <NoteLinkPath start={edgePoint(nb, 'action', end.x, end.y)} end={end} dot={dot} />
}

export const actNodeTypes = { act: ActNode, lane: LaneNode, note: NoteNode }
export const actEdgeTypes = { actflow: ActFlowEdge, actnotelink: ActNoteLink }
