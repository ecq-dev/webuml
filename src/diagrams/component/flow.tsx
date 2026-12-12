import { BaseEdge, EdgeLabelRenderer, Handle, NodeResizeControl, Position, useInternalNode, type Edge, type EdgeProps, type InternalNode, type Node, type NodeProps } from '@xyflow/react'
import { labelAt, lookedLine, LookHandle, type LookData } from '../../board/BendHandle'
import type { CompKind, CompLink, CompNode } from '../../types'
import { NoteLinkPath, NoteNode, type NoteRFNode } from '../../board/notes'
import { tr } from '../../i18n'

export type CompRFNode = Node<{ node: CompNode; holds: boolean; onResizeStart: () => void }, 'comp'>
export type CompRFEdge = Edge<{ link: CompLink; fromKind: CompKind; toKind: CompKind; look?: LookData }, 'complink'>
export type CompNoteLinkEdge = Edge<{ noteId: string; targetId: string; kind: 'node' | 'link'; relTo?: string }, 'compnotelink'>
export type CompAnyNode = CompRFNode | NoteRFNode

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left]
const BALL = 9
const SOCKET = 15

function CompNodeView({ data, selected }: NodeProps<CompRFNode>) {
  const n = data.node
  const handles = SIDES.map((s) => <Handle key={s} type="source" position={s} id={s} className="uc-handle" />)
  if (n.kind === 'interface')
    return (
      <div className="comp comp-interface">
        {handles}
        <i />
        <span>{n.name || tr('(無名)')}</span>
      </div>
    )
  return (
    <div className={`comp comp-component${n.w > 0 ? ' box' : ''}${data.holds ? ' holds' : ''}`}>
      {handles}
      {selected && (
        // The same grip as a memo's: the bottom-right corner only.
        <NodeResizeControl className="note-grip" position="bottom-right" minWidth={100} minHeight={44} onResizeStart={data.onResizeStart}>
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d="M11 4L4 11 M11 8L8 11" />
          </svg>
        </NodeResizeControl>
      )}
      <svg className="comp-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
        <path d="M8 5h12v14H8z M4 8h7v3H4z M4 13h7v3H4z" />
      </svg>
      <div className="comp-head">
        {n.stereotype.trim() && <small>«{n.stereotype.trim()}»</small>}
        <b>{n.name || tr('(無名)')}</b>
      </div>
    </div>
  )
}

type Box = { cx: number; cy: number; w: number; h: number }
const boxOf = (n: InternalNode): Box => {
  const w = n.measured.width ?? 160
  const h = n.measured.height ?? 56
  return { cx: n.internals.positionAbsolute.x + w / 2, cy: n.internals.positionAbsolute.y + h / 2, w, h }
}

// Point where the line from the centre of `b` towards (tx, ty) leaves the node (a circle for an interface).
function edgePoint(b: Box, round: number | undefined, tx: number, ty: number) {
  const dx = tx - b.cx
  const dy = ty - b.cy
  if (!dx && !dy) return { x: b.cx, y: b.cy }
  if (round) {
    const k = round / Math.hypot(dx, dy)
    return { x: b.cx + dx * k, y: b.cy + dy * k }
  }
  const k = 0.5 / Math.max(Math.abs(dx) / b.w, Math.abs(dy) / b.h)
  return { x: b.cx + dx * k, y: b.cy + dy * k }
}

function CompLinkEdge({ id, source, target, data, selected }: EdgeProps<CompRFEdge>) {
  const s = useInternalNode(source)
  const t = useInternalNode(target)
  if (!s || !t || !data) return null
  const { link, fromKind, toKind } = data
  const a = boxOf(s)
  const b = boxOf(t)
  const ballEnd = link.type !== 'dependency' && toKind === 'interface'
  const ballStart = link.type !== 'dependency' && !ballEnd && fromKind === 'interface'
  // The line stops at the ball, or at the socket round it.
  const reach = link.type === 'requires' ? SOCKET : BALL
  const p1 = edgePoint(a, ballStart ? reach : fromKind === 'interface' ? BALL : undefined, b.cx, b.cy)
  const p2 = edgePoint(b, ballEnd ? reach : toKind === 'interface' ? BALL : undefined, a.cx, a.cy)
  const text = link.label.trim()
  const { shape, ln } = lookedLine(data.look, a, b, p1, p2)
  const mid = labelAt(ln.mid, shape, selected)
  let deco = null
  if (link.type === 'dependency') {
    const ang = ln.angle
    const tip = ln.end
    const back = (side: number) => `${tip.x - Math.cos(ang) * 12 + Math.sin(ang) * side},${tip.y - Math.sin(ang) * 12 - Math.cos(ang) * side}`
    deco = <polyline className="arrow" points={`${back(6)} ${tip.x},${tip.y} ${back(-6)}`} />
  } else if (link.type === 'requires') {
    // A socket: half a circle round the interface, open towards the component.
    const c = ballEnd ? b : a
    const from = ballEnd ? a : b
    const base = Math.atan2(from.cy - c.cy, from.cx - c.cx)
    const pts = Array.from({ length: 11 }, (_, i) => {
      const th = base - Math.PI / 2 + (Math.PI * i) / 10
      return `${c.cx + Math.cos(th) * SOCKET},${c.cy + Math.sin(th) * SOCKET}`
    })
    deco = <polyline className="socket" points={pts.join(' ')} />
  }
  return (
    <g className={`uc-link${selected ? ' sel' : ''}${link.type === 'dependency' ? ' dashed' : ''}`}>
      <BaseEdge path={ln.d} interactionWidth={40} />
      {deco}
      <LookHandle look={data.look} shape={shape} selected={selected} a={a} b={b} p1={p1} p2={p2} at={ln.mid} />
      {text && (
        <EdgeLabelRenderer>
          <div data-edge={id} className="uc-link-label" style={{ transform: `translate(-50%, -50%) translate(${mid.x}px, ${mid.y}px)` }}>
            {text}
          </div>
        </EdgeLabelRenderer>
      )}
    </g>
  )
}

function CompNoteLink({ source, target, data }: EdgeProps<CompNoteLinkEdge>) {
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
    const p1 = edgePoint(tb, undefined, b2.cx, b2.cy)
    const p2 = edgePoint(b2, undefined, tb.cx, tb.cy)
    end = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }
    dot = true
  } else end = edgePoint(tb, undefined, nb.cx, nb.cy)
  return <NoteLinkPath start={edgePoint(nb, undefined, end.x, end.y)} end={end} dot={dot} />
}

export const compNodeTypes = { comp: CompNodeView, note: NoteNode }
export const compEdgeTypes = { complink: CompLinkEdge, compnotelink: CompNoteLink }
