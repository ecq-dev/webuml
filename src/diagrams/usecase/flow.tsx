import { BaseEdge, EdgeLabelRenderer, Handle, NodeResizer, Position, useInternalNode, type Edge, type EdgeProps, type InternalNode, type Node, type NodeProps } from '@xyflow/react'
import type { Actor, Boundary, UcLinkType, UseCase } from '../../types'
import { NoteLinkPath, NoteNode, type NoteRFNode } from '../../board/notes'
import { tr } from '../../i18n'
import { labelAt, lookedLine, LookHandle, type LookData } from '../../board/BendHandle'

export type ActorRFNode = Node<{ actor: Actor }, 'actor'>
export type UseCaseRFNode = Node<{ useCase: UseCase }, 'usecase'>
export type BoundaryRFNode = Node<{ boundary: Boundary; onTitle: (id: string, name: string) => void; onResizeStart: () => void }, 'boundary'>
export type UcRFNode = ActorRFNode | UseCaseRFNode | BoundaryRFNode | NoteRFNode
export type UcNoteLinkEdge = Edge<
  { noteId: string; targetId: string; kind: 'node' | 'link'; targetKind: 'actor' | 'usecase' | 'boundary'; relTo?: string; relKinds?: ['actor' | 'usecase', 'actor' | 'usecase'] },
  'ucnotelink'
>
export type UcLinkRFEdge = Edge<{ type: UcLinkType; look?: LookData; sourceKind: 'actor' | 'usecase'; targetKind: 'actor' | 'usecase' }, 'uclink'>

export const LINK_LABEL: Record<UcLinkType, string> = {
  association: tr('関連'),
  include: tr('包含 «include»'),
  extend: tr('拡張 «extend»'),
  generalization: tr('汎化'),
}

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left]
const Handles = () => (
  <>
    {SIDES.map((s) => (
      <Handle key={s} type="source" position={s} id={s} className="uc-handle" />
    ))}
  </>
)

function ActorNode({ data }: NodeProps<ActorRFNode>) {
  const { actor } = data
  return (
    <div className={`uc-actor ${actor.kind}`}>
      <Handles />
      {actor.kind === 'system' ? (
        <svg viewBox="0 0 48 56" width="48" height="56" aria-hidden="true">
          <rect x="6" y="8" width="36" height="40" rx="3" />
          <path d="M6 18h36M12 25h24M12 31h24M12 37h24" />
        </svg>
      ) : (
        <svg viewBox="0 0 48 64" width="48" height="64" aria-hidden="true">
          <circle cx="24" cy="10" r="8" />
          <path d="M24 18v22M8 26h32M24 40L10 60M24 40l14 20" />
        </svg>
      )}
      <b>{actor.name || tr('(無名)')}</b>
      {actor.kind === 'system' && <small>«system»</small>}
    </div>
  )
}

function UseCaseNode({ data }: NodeProps<UseCaseRFNode>) {
  const u = data.useCase
  return (
    <div className="uc-oval">
      <Handles />
      {u.code && <small className="mono">{u.code}</small>}
      <b>{u.name || tr('(無名)')}</b>
    </div>
  )
}

function BoundaryNode({ data, selected }: NodeProps<BoundaryRFNode>) {
  const { boundary: b, onResizeStart } = data
  return (
    <div className={`uc-boundary${selected ? ' sel' : ''}`}>
      <NodeResizer isVisible={selected} minWidth={160} minHeight={120} onResizeStart={onResizeStart} />
      <Handle type="source" position={Position.Top} isConnectable={false} className="note-handle" />
      <div className="uc-boundary-title">{b.name || tr('(システム名)')}</div>
    </div>
  )
}

type Box = { cx: number; cy: number; w: number; h: number }
const boxOf = (n: InternalNode): Box => {
  const w = n.measured.width ?? 150
  const h = n.measured.height ?? 60
  return { cx: n.internals.positionAbsolute.x + w / 2, cy: n.internals.positionAbsolute.y + h / 2, w, h }
}

// Point where the line from the centre of `b` towards (tx, ty) leaves the shape.
function edgePoint(b: Box, kind: 'actor' | 'usecase', tx: number, ty: number) {
  const dx = tx - b.cx
  const dy = ty - b.cy
  if (!dx && !dy) return { x: b.cx, y: b.cy }
  if (kind === 'usecase') {
    const k = 1 / Math.sqrt((dx / (b.w / 2)) ** 2 + (dy / (b.h / 2)) ** 2)
    return { x: b.cx + dx * k, y: b.cy + dy * k }
  }
  const k = 0.5 / Math.max(Math.abs(dx) / b.w, Math.abs(dy) / b.h)
  return { x: b.cx + dx * k, y: b.cy + dy * k }
}

function UcLinkEdge({ id, source, target, data, selected }: EdgeProps<UcLinkRFEdge>) {
  const s = useInternalNode(source)
  const t = useInternalNode(target)
  if (!s || !t || !data) return null
  const a = boxOf(s)
  const b = boxOf(t)
  const p1 = edgePoint(a, data.sourceKind, b.cx, b.cy)
  const p2 = edgePoint(b, data.targetKind, a.cx, a.cy)
  const gen = data.type === 'generalization'
  const { shape, ln } = lookedLine(data.look, a, b, p1, p2, gen ? 14 : 0)
  const ang = ln.angle
  const back = (len: number, side: number) => ({
    x: ln.end.x - Math.cos(ang) * len + Math.sin(ang) * side,
    y: ln.end.y - Math.sin(ang) * len - Math.cos(ang) * side,
  })
  const l1 = back(12, 6)
  const l2 = back(12, -6)
  const tri = `${ln.end.x},${ln.end.y} ${back(14, 7).x},${back(14, 7).y} ${back(14, -7).x},${back(14, -7).y}`
  const lm = labelAt(ln.mid, shape, selected)
  const mx = lm.x
  const my = lm.y
  const dashed = data.type === 'include' || data.type === 'extend'
  return (
    <g className={`uc-link${selected ? ' sel' : ''}${dashed ? ' dashed' : ''}`}>
      <BaseEdge path={ln.d} interactionWidth={40} />
      {dashed && <polyline className="arrow" points={`${l1.x},${l1.y} ${ln.end.x},${ln.end.y} ${l2.x},${l2.y}`} />}
      {data.type === 'generalization' && <polygon className="tri" points={tri} />}
      <LookHandle look={data.look} shape={shape} selected={selected} a={a} b={b} p1={p1} p2={p2} at={ln.mid} />
      {dashed && (
        <EdgeLabelRenderer>
          <div data-edge={id} className="uc-link-label" style={{ transform: `translate(-50%, -50%) translate(${mx}px, ${my}px)` }}>
            «{data.type}»
          </div>
        </EdgeLabelRenderer>
      )}
    </g>
  )
}

function clipRect(b: Box, tx: number, ty: number) {
  return edgePoint(b, 'actor', tx, ty)
}

function UcNoteLink({ source, target, data }: EdgeProps<UcNoteLinkEdge>) {
  const n = useInternalNode(source)
  const t = useInternalNode(target)
  const t2 = useInternalNode(data?.relTo ?? target)
  if (!n || !t || !t2 || !data) return null
  const nb = boxOf(n)
  const tb = boxOf(t)
  let end: { x: number; y: number }
  let dot = false
  if (data.kind === 'link' && data.relKinds) {
    const b2 = boxOf(t2)
    const p1 = edgePoint(tb, data.relKinds[0], b2.cx, b2.cy)
    const p2 = edgePoint(b2, data.relKinds[1], tb.cx, tb.cy)
    end = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }
    dot = true
  } else {
    end = data.targetKind === 'usecase' ? edgePoint(tb, 'usecase', nb.cx, nb.cy) : clipRect(tb, nb.cx, nb.cy)
  }
  const start = clipRect(nb, end.x, end.y)
  return <NoteLinkPath start={start} end={end} dot={dot} />
}

export const ucNodeTypes = { actor: ActorNode, usecase: UseCaseNode, boundary: BoundaryNode, note: NoteNode }
export const ucEdgeTypes = { uclink: UcLinkEdge, ucnotelink: UcNoteLink }
