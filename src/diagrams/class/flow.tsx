import { BaseEdge, EdgeLabelRenderer, Handle, NodeResizeControl, Position, useInternalNode, useStore, type Edge, type EdgeProps, type InternalNode, type Node, type NodeProps } from '@xyflow/react'
import { lookedLine, LookHandle, type LookData } from '../../board/BendHandle'
import { createContext, useContext, useState } from 'react'
import type { ClassBox, ClassPackage, ClassRelation } from '../../types'
import { NoteLinkPath, NoteNode, type NoteRFNode } from '../../board/notes'
import { tr } from '../../i18n'
import { membersOf, type Member, type MemberKind } from './rows'

export type ClassRFNode = Node<{ box: ClassBox; show: 'all' | 'attrs' | 'name'; setFold: (fold: boolean) => void }, 'class'>
export type PackageRFNode = Node<{ pkg: ClassPackage; onResizeStart: () => void }, 'pkg'>
export type ClassRFEdge = Edge<{ rel: ClassRelation; setBend: (bend: ClassRelation['bend']) => void; look?: LookData }, 'classrel'>
export type ClassNoteLinkEdge = Edge<{ noteId: string; targetId: string; kind: 'node' | 'link'; relTo?: string }, 'classnotelink'>
export type ClassAnyNode = ClassRFNode | PackageRFNode | NoteRFNode

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left]

// «interface» / «enumeration» come from the kind; a stereotype of the user's own is added.
const stereotypes = (c: ClassBox) => [c.kind === 'interface' ? 'interface' : c.kind === 'enum' ? 'enumeration' : '', c.stereotype.trim()].filter(Boolean)

// One member line: `{static}` underlines it, `{abstract}` slants it; the tags themselves are not shown.
// A member can be chosen (to edit, copy, move, colour or remove it by itself): the board that owns the choice hands it down through this.
export type MemberRef = { boxId: string; kind: MemberKind; id: string }
export interface MemberSel {
  sel: MemberRef | null
  // The member a drag is over (where it would be dropped).
  over: string | null
  choose: (ref: MemberRef, el: HTMLElement) => void
  // A press on the chosen member: it can be dragged to another place.
  press: (ref: MemberRef, e: React.PointerEvent) => void
  stop: () => void
}
export const MemberContext = createContext<MemberSel | null>(null)

function MemberRow({ m, at }: { m: Member; at: MemberRef }) {
  const ctx = useContext(MemberContext)
  const text = m.text
  const stat = text.includes('{static}')
  const abs = text.includes('{abstract}')
  const on = !!ctx?.sel && ctx.sel.boxId === at.boxId && ctx.sel.id === at.id
  const shown = text.replace(/\{(static|abstract)\}/g, '').trim()
  return (
    <div
      data-member={at.id}
      data-obj={at.id}
      className={`cls-line mono${stat ? ' static' : ''}${abs ? ' abs' : ''}${on ? ' sel nodrag' : ''}${ctx ? ' pick' : ''}${ctx?.over === at.id ? ' over' : ''}`}
      onPointerDown={ctx && on ? (e) => ctx.press(at, e) : undefined}
      onClick={
        ctx
          ? (e) => {
              e.stopPropagation()
              ctx.choose(at, e.currentTarget)
            }
          : undefined
      }
    >
      {shown}
    </div>
  )
}

function ClassNode({ data }: NodeProps<ClassRFNode>) {
  const c = data.box
  const attrs = membersOf(c, 'attributes')
  const ops = membersOf(c, 'operations')
  const full = c.kind === 'class' || c.kind === 'abstract'
  // What the whole diagram shows beside what this class has folded away.
  const showAttrs = data.show !== 'name' && !c.fold
  const showOps = data.show === 'all' && !c.fold
  const foldable = data.show === 'all' && attrs.length + ops.length > 0
  return (
    <div className={`cls ${c.kind}`}>
      {SIDES.map((s) => (
        <Handle key={s} type="source" position={s} id={s} className="uc-handle" />
      ))}
      <div className="cls-head">
        {stereotypes(c).map((s) => (
          <small key={s}>«{s}»</small>
        ))}
        <b className={c.kind === 'abstract' ? 'abs' : ''}>
          {c.name || tr('(無名)')}
          {c.typeParams.trim() && <span className="cls-gen">{`<${c.typeParams.trim()}>`}</span>}
        </b>
        {foldable && (
          <button
            className="cls-fold nodrag nopan"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => (e.stopPropagation(), data.setFold(!c.fold))}
            aria-label={c.fold ? tr('属性と操作を開く') : tr('属性と操作をたたむ')}
            aria-expanded={!c.fold}
          >
            {c.fold ? '▸' : '▾'}
          </button>
        )}
      </div>
      {showAttrs && (attrs.length > 0 || full) && (
        <div className="cls-sec">
          {attrs.map((m) => (
            <MemberRow key={m.id} m={m} at={{ boxId: c.id, kind: 'attributes', id: m.id }} />
          ))}
        </div>
      )}
      {showOps && (ops.length > 0 || full) && (
        <div className="cls-sec">
          {ops.map((m) => (
            <MemberRow key={m.id} m={m} at={{ boxId: c.id, kind: 'operations', id: m.id }} />
          ))}
        </div>
      )}
    </div>
  )
}

// A package: a frame behind the classes. Only its title (to move it) and its resize grip take the pointer.
function PackageNode({ data, selected }: NodeProps<PackageRFNode>) {
  return (
    <div className={`cls-pkg${selected ? ' sel' : ''}`}>
      {selected && (
        <NodeResizeControl className="note-grip" position="bottom-right" minWidth={140} minHeight={100} onResizeStart={data.onResizeStart}>
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d="M11 4L4 11 M11 8L8 11" />
          </svg>
        </NodeResizeControl>
      )}
      <Handle type="source" position={Position.Top} isConnectable={false} className="note-handle" />
      <div className="cls-pkg-title">{data.pkg.name || tr('(無名)')}</div>
    </div>
  )
}

type Box = { cx: number; cy: number; w: number; h: number }
const boxOf = (n: InternalNode): Box => {
  const w = n.measured.width ?? 160
  const h = n.measured.height ?? 80
  return { cx: n.internals.positionAbsolute.x + w / 2, cy: n.internals.positionAbsolute.y + h / 2, w, h }
}

// Point where the line from the centre of `b` towards (tx, ty) leaves the box.
function edgePoint(b: Box, tx: number, ty: number) {
  const dx = tx - b.cx
  const dy = ty - b.cy
  if (!dx && !dy) return { x: b.cx, y: b.cy }
  const k = 0.5 / Math.max(Math.abs(dx) / b.w, Math.abs(dy) / b.h)
  return { x: b.cx + dx * k, y: b.cy + dy * k }
}

const DASHED = new Set(['realization', 'dependency'])

function ClassRelEdge({ id, source, target, data, selected }: EdgeProps<ClassRFEdge>) {
  const s = useInternalNode(source)
  const t = useInternalNode(target)
  const assoc = useInternalNode(data?.rel.via || source)
  const zoom = useStore((st) => st.transform[2])
  // While the bend is dragged the line follows at once; it is saved when it is let go.
  const [held, setHeld] = useState<{ x: number; y: number } | null>(null)
  if (!s || !t || !data) return null
  const { rel } = data
  const a = boxOf(s)
  const b = boxOf(t)
  // A curve or an elbow (the look of the line); a straight line may have a bend point of its own (rel.bend).
  const curved = !!data.look?.shape && data.look.shape !== 'straight'
  const bend = curved ? null : (held ?? rel.bend)
  const centre = { x: (a.cx + b.cx) / 2, y: (a.cy + b.cy) / 2 }
  const via = bend ? { x: centre.x + bend.x, y: centre.y + bend.y } : null
  const q1 = edgePoint(a, via?.x ?? b.cx, via?.y ?? b.cy)
  const q2 = edgePoint(b, via?.x ?? a.cx, via?.y ?? a.cy)
  const { shape, ln } = lookedLine(data.look, a, b, q1, q2)
  const p1 = curved ? ln.start : q1
  const p2 = curved ? ln.end : q2
  // The direction at each end: the whole line, the two legs of a bent one, or the ends of a curve or an elbow.
  const dir = (from: { x: number; y: number }, to: { x: number; y: number }) => Math.atan2(to.y - from.y, to.x - from.x)
  const ang1 = curved ? ln.startAngle : dir(p1, via ?? p2)
  const ang2 = curved ? ln.angle : dir(via ?? p1, p2)
  const [c1, s1, c2, s2] = [Math.cos(ang1), Math.sin(ang1), Math.cos(ang2), Math.sin(ang2)]
  // A point `along` units from p2 back along its leg, `side` units to the left of the line.
  const at2 = (along: number, side: number) => ({ x: p2.x - c2 * along + s2 * side, y: p2.y - s2 * along - c2 * side })
  // The same from p1 along its leg.
  const at1 = (along: number, side: number) => ({ x: p1.x + c1 * along - s1 * side, y: p1.y + s1 * along + c1 * side })
  const pts = (...ps: { x: number; y: number }[]) => ps.map((p) => `${p.x},${p.y}`).join(' ')

  const hollowEnd = rel.type === 'inheritance' || rel.type === 'realization'
  const openEnd = rel.type === 'directed' || rel.type === 'dependency'
  const diamond = rel.type === 'aggregation' || rel.type === 'composition'
  const lineEnd = hollowEnd ? at2(14, 0) : p2
  const lineStart = diamond ? at1(18, 0) : p1
  const mid = curved ? ln.mid : (via ?? { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 })
  // Beside an end: multiplicity on one side of the line, the role on the other.
  const near = (p: { x: number; y: number }, towards: 1 | -1, side: 1 | -1, c: number, sn: number) => ({ x: p.x + c * 18 * towards - sn * 12 * side, y: p.y + sn * 18 * towards + c * 12 * side })
  const label = (text: string, p: { x: number; y: number }, cls = '') =>
    text.trim() && (
      <div data-edge={id} className={`uc-link-label${cls}`} style={{ transform: `translate(-50%, -50%) translate(${p.x}px, ${p.y}px)` }}>
        {text}
      </div>
    )
  // A curve or an elbow is cut short at the ends the same way (the marks are drawn over them).
  const path = curved
    ? lookedLine(data.look, a, b, q1, q2, hollowEnd ? 14 : 0).ln.d.replace(/^M[^ QL]+/, `M${lineStart.x},${lineStart.y}`)
    : `M${lineStart.x},${lineStart.y}${via ? ` L${via.x},${via.y}` : ''} L${lineEnd.x},${lineEnd.y}`
  // Drag the dot on the middle of a chosen line to bend it; a double click straightens it.
  const dragBend = (e: React.PointerEvent) => {
    e.stopPropagation()
    e.preventDefault()
    const x0 = e.clientX
    const y0 = e.clientY
    const from = rel.bend ?? { x: 0, y: 0 }
    let now = from
    const move = (ev: PointerEvent) => {
      now = { x: Math.round(from.x + (ev.clientX - x0) / zoom), y: Math.round(from.y + (ev.clientY - y0) / zoom) }
      setHeld(now)
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      setHeld(null)
      if (now.x !== from.x || now.y !== from.y) {
        data.setBend(now)
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up, { once: true })
  }
  const target2 = assoc && rel.via && assoc.id !== source ? boxOf(assoc) : null
  const joint = target2 ? edgePoint(target2, mid.x, mid.y) : null
  return (
    <g className={`uc-link${selected ? ' sel' : ''}${DASHED.has(rel.type) ? ' dashed' : ''}`}>
      <BaseEdge path={path} interactionWidth={40} />
      {hollowEnd && <polygon className="tri" points={pts(p2, at2(14, 7), at2(14, -7))} />}
      {openEnd && <polyline className="arrow" points={pts(at2(12, 6), p2, at2(12, -6))} />}
      {diamond && <polygon className={rel.type === 'composition' ? 'dia fill' : 'dia'} points={pts(p1, at1(9, 5), at1(18, 0), at1(9, -5))} />}
      {joint && <line className="cls-via" x1={mid.x} y1={mid.y} x2={joint.x} y2={joint.y} />}
      {selected && !curved && <circle className="cls-bend nodrag nopan" cx={mid.x} cy={mid.y} r="6" onPointerDown={dragBend} onDoubleClick={() => data.setBend(null)} />}
      <LookHandle look={data.look} shape={shape} selected={selected} a={a} b={b} p1={q1} p2={q2} at={ln.mid} free={curved} />
      <EdgeLabelRenderer>
        {label(rel.label, { x: mid.x, y: mid.y - (selected ? 14 : 0) })}
        {label(rel.fromMult, near(p1, 1, 1, c1, s1))}
        {label(rel.toMult, near(p2, -1, 1, c2, s2))}
        {label(rel.fromRole, near(p1, 1, -1, c1, s1), ' role')}
        {label(rel.toRole, near(p2, -1, -1, c2, s2), ' role')}
      </EdgeLabelRenderer>
    </g>
  )
}

function ClassNoteLink({ source, target, data }: EdgeProps<ClassNoteLinkEdge>) {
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

export const classNodeTypes = { class: ClassNode, pkg: PackageNode, note: NoteNode }
export const classEdgeTypes = { classrel: ClassRelEdge, classnotelink: ClassNoteLink }
