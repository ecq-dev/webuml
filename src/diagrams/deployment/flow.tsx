import { NodeResizeControl, BaseEdge, EdgeLabelRenderer, Handle, Position, useInternalNode, type Edge, type EdgeProps, type InternalNode, type Node, type NodeProps } from '@xyflow/react'
import type { DeployLink, DeployNode } from '../../types'
import { NoteLinkPath, NoteNode, type NoteRFNode } from '../../board/notes'
import { labelAt, lookedLine, LookHandle, type LookData } from '../../board/BendHandle'
import { tr } from '../../i18n'
import { artifactLines, kindStereotype } from './model'

export type DepRFNode = Node<{ node: DeployNode; holds: boolean; onResizeStart: () => void }, 'dep'>
export type DepRFEdge = Edge<{ link: DeployLink; look?: LookData }, 'deplink'>
export type DepNoteLinkEdge = Edge<{ noteId: string; targetId: string; kind: 'node' | 'link'; relTo?: string }, 'depnotelink'>
export type DepAnyNode = DepRFNode | NoteRFNode

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left]

// Small pictures of the kinds (24x24).
const SHAPE: Record<DeployNode['kind'], string> = {
  node: 'M4 9h12v11H4z M4 9l4-4h12v11l-4 4 M16 9l4-4',
  device: 'M3 5h18v11H3z M8 20h8 M12 16v4',
  environment: 'M4 9h12v11H4z M4 9l4-4h12v11l-4 4 M16 9l4-4 M8 14h4',
  component: 'M7 5h13v14H7z M4 8h6v3H4z M4 13h6v3H4z',
  database: 'M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3z M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6 M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3',
}

function DepNode({ data, selected }: NodeProps<DepRFNode>) {
  const n = data.node
  const attrs = artifactLines(n.attributes)
  const arts = artifactLines(n.artifacts)
  const stereo = [kindStereotype(n.kind), n.stereotype.trim()].filter(Boolean)
  return (
    <div className={`dep dep-${n.kind}${n.w > 0 ? ' box' : ''}${data.holds ? ' holds' : ''}`}>
      {selected && (
        // The same grip as a memo's: the bottom-right corner only.
        <NodeResizeControl className="note-grip" position="bottom-right" minWidth={100} minHeight={44} onResizeStart={data.onResizeStart}>
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d="M11 4L4 11 M11 8L8 11" />
          </svg>
        </NodeResizeControl>
      )}
      {SIDES.map((s) => (
        <Handle key={s} type="source" position={s} id={s} className="uc-handle" />
      ))}
      <div className="dep-head">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d={SHAPE[n.kind]} />
        </svg>
        <div>
          {stereo.map((s) => (
            <small key={s}>«{s}»</small>
          ))}
          <b>{n.name || tr('(無名)')}</b>
        </div>
      </div>
      {attrs.length > 0 && (
        <div className="dep-attrs mono">
          {attrs.map((a, i) => (
            <div key={i} className="dep-attr">
              {a}
            </div>
          ))}
        </div>
      )}
      {arts.length > 0 && (
        <div className="dep-arts">
          {arts.map((a, i) => (
            <div key={i} className="dep-art">
              {a}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

type Box = { cx: number; cy: number; w: number; h: number }
const boxOf = (n: InternalNode): Box => {
  const w = n.measured.width ?? 160
  const h = n.measured.height ?? 60
  return { cx: n.internals.positionAbsolute.x + w / 2, cy: n.internals.positionAbsolute.y + h / 2, w, h }
}

function edgePoint(b: Box, tx: number, ty: number) {
  const dx = tx - b.cx
  const dy = ty - b.cy
  if (!dx && !dy) return { x: b.cx, y: b.cy }
  const k = 0.5 / Math.max(Math.abs(dx) / b.w, Math.abs(dy) / b.h)
  return { x: b.cx + dx * k, y: b.cy + dy * k }
}

function DepLinkEdge({ id, source, target, data, selected }: EdgeProps<DepRFEdge>) {
  const s = useInternalNode(source)
  const t = useInternalNode(target)
  if (!s || !t || !data) return null
  const a = boxOf(s)
  const b = boxOf(t)
  const p1 = edgePoint(a, b.cx, b.cy)
  const p2 = edgePoint(b, a.cx, a.cy)
  const dep = data.link.type === 'dependency'
  const { shape, ln } = lookedLine(data.look, a, b, p1, p2)
  const ang = ln.angle
  const back = (side: number) => `${ln.end.x - Math.cos(ang) * 12 + Math.sin(ang) * side},${ln.end.y - Math.sin(ang) * 12 - Math.cos(ang) * side}`
  const label = data.link.label.trim()
  return (
    <g className={`uc-link${selected ? ' sel' : ''}${dep ? ' dashed' : ''}`}>
      <BaseEdge path={ln.d} interactionWidth={40} />
      {dep && <polyline className="arrow" points={`${back(6)} ${ln.end.x},${ln.end.y} ${back(-6)}`} />}
      <LookHandle look={data.look} shape={shape} selected={selected} a={a} b={b} p1={p1} p2={p2} at={ln.mid} />
      {label && (
        <EdgeLabelRenderer>
          <div data-edge={id} className="uc-link-label" style={{ transform: `translate(-50%, -50%) translate(${labelAt(ln.mid, shape, selected).x}px, ${labelAt(ln.mid, shape, selected).y}px)` }}>
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </g>
  )
}

function DepNoteLink({ source, target, data }: EdgeProps<DepNoteLinkEdge>) {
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
    const p1 = edgePoint(tb, b2.cx, b2.cy)
    const p2 = edgePoint(b2, tb.cx, tb.cy)
    end = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }
    dot = true
  } else end = edgePoint(tb, nb.cx, nb.cy)
  return <NoteLinkPath start={edgePoint(nb, end.x, end.y)} end={end} dot={dot} />
}

export const depNodeTypes = { dep: DepNode, note: NoteNode }
export const depEdgeTypes = { deplink: DepLinkEdge, depnotelink: DepNoteLink }
