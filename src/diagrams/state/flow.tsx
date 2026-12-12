import { BaseEdge, EdgeLabelRenderer, Handle, NodeResizeControl, Position, useInternalNode, type Edge, type EdgeProps, type InternalNode, type Node, type NodeProps } from '@xyflow/react'
import { labelAt, lookedLine, LookHandle, type LookData } from '../../board/BendHandle'
import type { StateKind, StateNode, StateTransition } from '../../types'
import { NoteLinkPath, NoteNode, type NoteRFNode } from '../../board/notes'
import { tr } from '../../i18n'
import { activityLines, transitionLabel } from './model'

export type StRFNode = Node<{ node: StateNode; holds: boolean; onResizeStart: () => void }, 'st'>
export type StRFEdge = Edge<{ transition: StateTransition; fromKind: StateKind; toKind: StateKind; loop: number; look?: LookData }, 'sttrans'>
export type StNoteLinkEdge = Edge<{ noteId: string; targetId: string; kind: 'node' | 'link'; targetKind: StateKind; relTo?: string }, 'stnotelink'>
export type StAnyNode = StRFNode | NoteRFNode

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left]

function StNode({ data, selected }: NodeProps<StRFNode>) {
  const n = data.node
  const lines = activityLines(n.activities)
  return (
    <div className={`st st-${n.kind}${n.w > 0 ? ' box' : ''}${data.holds ? ' holds' : ''}`}>
      {SIDES.map((s) => (
        <Handle key={s} type="source" position={s} id={s} className="uc-handle" />
      ))}
      {n.kind === 'state' && (
        <>
          {selected && (
            // The same grip as a memo's: the bottom-right corner only.
            <NodeResizeControl className="note-grip" position="bottom-right" minWidth={90} minHeight={40} onResizeStart={data.onResizeStart}>
              <svg viewBox="0 0 12 12" aria-hidden="true">
                <path d="M11 4L4 11 M11 8L8 11" />
              </svg>
            </NodeResizeControl>
          )}
          <div className="st-head">{n.name || tr('(無名)')}</div>
          {lines.length > 0 && (
            <div className="st-acts">
              {lines.map((l, i) => (
                <div key={i}>{l}</div>
              ))}
            </div>
          )}
        </>
      )}
      {n.kind === 'final' && <i />}
      {(n.kind === 'fork' || n.kind === 'join') && <b className="st-bar" />}
      {n.kind === 'choice' && (
        <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true">
          <path d="M20 2L38 20 20 38 2 20z" />
        </svg>
      )}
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
function edgePoint(b: Box, kind: StateKind, tx: number, ty: number) {
  const dx = tx - b.cx
  const dy = ty - b.cy
  if (!dx && !dy) return { x: b.cx, y: b.cy }
  let k: number
  if (kind === 'initial' || kind === 'final') k = Math.min(b.w, b.h) / 2 / Math.hypot(dx, dy)
  else if (kind === 'choice') k = 1 / (Math.abs(dx) / (b.w / 2) + Math.abs(dy) / (b.h / 2))
  else k = 0.5 / Math.max(Math.abs(dx) / b.w, Math.abs(dy) / b.h)
  return { x: b.cx + dx * k, y: b.cy + dy * k }
}

function StTransEdge({ id, source, target, data, selected }: EdgeProps<StRFEdge>) {
  const s = useInternalNode(source)
  const t = useInternalNode(target)
  if (!s || !t || !data) return null
  const a = boxOf(s)
  const b = boxOf(t)
  const text = transitionLabel(data.transition)
  const label = (x: number, y: number, anchor = '-50%, -50%') =>
    text && (
      <EdgeLabelRenderer>
        <div data-edge={id} className="uc-link-label" style={{ transform: `translate(${anchor.split(',')[0]}, ${anchor.split(',')[1]}) translate(${x}px, ${y}px)` }}>
          {text}
        </div>
      </EdgeLabelRenderer>
    )
  if (source === target) {
    // A transition from a state to itself: a small loop over its top edge.
    const top = a.cy - a.h / 2
    const x = a.cx - 14 + (data.loop % 2 ? 1 : -1) * Math.ceil(data.loop / 2) * 46
    return (
      <g className={`uc-link${selected ? ' sel' : ''}`}>
        <BaseEdge path={`M${x},${top} V${top - 26} H${x + 36} V${top - 8}`} interactionWidth={40} />
        <polygon className="head" points={`${x + 36},${top} ${x + 31},${top - 10} ${x + 41},${top - 10}`} />
        {label(x + 18, top - 30, '-50%, -100%')}
      </g>
    )
  }
  const p1 = edgePoint(a, data.fromKind, b.cx, b.cy)
  const p2 = edgePoint(b, data.toKind, a.cx, a.cy)
  const { shape, ln } = lookedLine(data.look, a, b, p1, p2, 8)
  const ang = ln.angle
  const tip = ln.end
  const back = (len: number, side: number) => ({ x: tip.x - Math.cos(ang) * len + Math.sin(ang) * side, y: tip.y - Math.sin(ang) * len - Math.cos(ang) * side })
  const l = back(10, 5)
  const r = back(10, -5)
  return (
    <g className={`uc-link${selected ? ' sel' : ''}`}>
      <BaseEdge path={ln.d} interactionWidth={40} />
      <polygon className="head" points={`${tip.x},${tip.y} ${l.x},${l.y} ${r.x},${r.y}`} />
      <LookHandle look={data.look} shape={shape} selected={selected} a={a} b={b} p1={p1} p2={p2} at={ln.mid} />
      {label(labelAt(ln.mid, shape, selected).x, labelAt(ln.mid, shape, selected).y)}
    </g>
  )
}

function StNoteLink({ source, target, data }: EdgeProps<StNoteLinkEdge>) {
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
    const p2 = edgePoint(b2, 'state', tb.cx, tb.cy)
    end = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }
    dot = true
  } else end = edgePoint(tb, data.targetKind, nb.cx, nb.cy)
  return <NoteLinkPath start={edgePoint(nb, 'state', end.x, end.y)} end={end} dot={dot} />
}

export const stNodeTypes = { st: StNode, note: NoteNode }
export const stEdgeTypes = { sttrans: StTransEdge, stnotelink: StNoteLink }
