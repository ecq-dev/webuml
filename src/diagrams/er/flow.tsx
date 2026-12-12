import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { BaseEdge, EdgeLabelRenderer, getBezierPath, Handle, Position, useInternalNode, useReactFlow, type InternalNode, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react'
import { BendHandle } from '../../board/BendHandle'
import { bendAt, shapedLine } from '../../board/linePath'
import { endKinds, KIND_LABEL, names, typeLabel } from './model'
import type { DisplayMode, EndKind, Entity, LineShape, Placement, Relation } from '../../types'
import { NoteLinkPath, NoteNode } from '../../board/notes'
import { boxAt, markDropTarget } from '../../board/useBoard'
import { tr } from '../../i18n'

export type EntityRFNode = Node<
  {
    entity: Entity
    placement: Placement
    display: DisplayMode
    showNotNull: boolean
    copyMode: boolean
    onCopy: (text: string) => void
    selectedColumnId: string | null
    onMoveColumn: (entityId: string, columnId: string, targetId: string) => void
    onColumn: (entityId: string, columnId: string, dbl: boolean, x: number, y: number) => void
  },
  'entity'
>
export type End = 'from' | 'to'
export type RelationRFEdge = Edge<
  {
    relation: Relation
    // Non-identifying foreign key: drawn dashed.
    dashed?: boolean
    so: number
    to: number
    onReconnect: (relationId: string, end: End, entityId: string) => void
    onEndMenu: (relationId: string, end: End, x: number, y: number) => void
    // An end dot was taken hold of and is being dragged.
    onGrab?: () => void
    // Saves a new bend of a curve or an elbow (the handle in the middle of a chosen line); undefined puts it back.
    onBend?: (shape: LineShape, v: number | undefined) => void
  },
  'relation'
>
export type NoteLinkEdge = Edge<{ kind: 'entity' | 'relation'; noteId: string; targetId: string; relTo?: string; so?: number; to?: number }, 'noteLink'>

function EntityNode({ data }: NodeProps<EntityRFNode>) {
  const { entity: e, placement, display, showNotNull, copyMode, onCopy, selectedColumnId, onColumn, onMoveColumn } = data
  // Reordering: press-and-drag on the selected row (it opts out of node dragging while selected).
  const colsRef = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ id: string; over: string } | null>(null)
  const pen = useRef<{ down: { x: number; y: number } | null; last: { id: string; t: number } }>({ down: null, last: { id: '', t: 0 } })
  const rowAt = (y: number, fallback: string) => {
    const rows = Array.from(colsRef.current?.querySelectorAll<HTMLElement>('[data-col]') ?? [])
    const hit = rows.find((r) => y < r.getBoundingClientRect().top + r.offsetHeight / 2)
    return (hit ?? rows[rows.length - 1])?.dataset.col ?? fallback
  }
  const head = names(e.logicalName, e.physicalName, display)
  const copy = (text: string) =>
    copyMode && text
      ? {
          'data-copy': '',
          title: tr('クリックでコピー'),
          onClick: (ev: ReactMouseEvent) => {
            ev.stopPropagation()
            onCopy(text)
          },
        }
      : {}
  const both = display === 'both'
  const shown = placement.pkOnly ? e.columns.filter((c) => c.pk) : e.columns
  const hidden = e.columns.length - shown.length
  // The NOT NULL column is added only when a row has the badge, so a table without any has no empty space at its right.
  const anyNn = showNotNull && shown.some((c) => c.notNull && !c.pk)
  return (
    <div className={`ent ${e.kind}${copyMode ? ' copy-mode' : ''}`}>
      <Handle type="source" position={Position.Left} id="l" className="ent-handle" />
      <Handle type="source" position={Position.Right} id="r" className="ent-handle" />
      <Handle type="source" position={Position.Top} id="t" className="ent-handle" />
      <Handle type="source" position={Position.Bottom} id="b" className="ent-handle" />
      <div className="ent-head">
        <div className="ent-title">
          <b {...copy(head.main)}>{head.main || tr('(無名)')}</b>
          <span className={`kind ${e.kind}`}>{KIND_LABEL[e.kind]}</span>
        </div>
        {head.sub && (
          <span className="mono" {...copy(head.sub)}>
            {head.sub}
          </span>
        )}
      </div>
      {e.kind === 'sequence' && (
        <div className="ent-seq mono">
          {seqLines(e).map((l) => (
            <div key={l}>{l}</div>
          ))}
        </div>
      )}
      {e.kind !== 'sequence' && e.columns.length === 0 && <div className="ent-empty">{tr('カラムなし')}</div>}
      <div className={`ent-cols${anyNn ? ' has-nn' : ''}`} ref={colsRef} style={{ ['--n' as string]: both ? 2 : 1 }}>
        {shown.map((c) => {
          const logical = both ? c.logicalName : c.logicalName || c.physicalName
          const physical = both ? c.physicalName : c.physicalName || c.logicalName
          const single = display === 'logical' ? logical : physical
          return (
            <div
              key={c.id}
              data-col={c.id}
              data-obj={c.id}
              className={`ent-col${c.pk ? ' pk' : ''}${selectedColumnId === c.id ? ' sel nodrag nopan' : ''}${drag?.id === c.id ? ' dragging' : ''}${
                drag && drag.over === c.id && drag.id !== c.id ? (shown.findIndex((x) => x.id === drag.over) < shown.findIndex((x) => x.id === drag.id) ? ' drop-before' : ' drop-after') : ''
              }`}
              onPointerDown={(ev) => {
                if (ev.pointerType === 'pen') pen.current.down = { x: ev.clientX, y: ev.clientY }
                if (selectedColumnId === c.id) {
                  ev.currentTarget.setPointerCapture(ev.pointerId)
                  setDrag({ id: c.id, over: c.id })
                }
              }}
              onPointerMove={drag?.id === c.id ? (ev) => setDrag({ id: c.id, over: rowAt(ev.clientY, c.id) }) : undefined}
              onPointerUp={(ev) => {
                if (drag?.id === c.id) {
                  if (drag.over !== c.id) onMoveColumn(e.id, c.id, drag.over)
                  setDrag(null)
                }
                // Apple Pencil: the browser can swallow the tap's click while the node-drag handler is active,
                // so a short tap is recognised from the pointer events instead.
                const down = pen.current.down
                pen.current.down = null
                if (ev.pointerType !== 'pen' || !down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 10) return
                const now = Date.now()
                const dbl = pen.current.last.id === c.id && now - pen.current.last.t < 450
                pen.current.last = dbl ? { id: '', t: 0 } : { id: c.id, t: now }
                onColumn(e.id, c.id, dbl, ev.clientX, ev.clientY)
              }}
              onPointerCancel={drag?.id === c.id ? () => setDrag(null) : undefined}
              onClick={(ev) => onColumn(e.id, c.id, false, ev.clientX, ev.clientY)}
              onDoubleClick={(ev) => {
                ev.stopPropagation()
                onColumn(e.id, c.id, true, ev.clientX, ev.clientY)
              }}
            >
              <span className="badges">
                {c.pk && <i className="badge pk">PK</i>}
                {c.fk && <i className="badge fk">FK</i>}
                {c.unique && <i className="badge uq">UQ</i>}
              </span>
              {both ? (
                <>
                  <span className="cl" {...copy(logical)}>
                    {logical || '\u00a0'}
                  </span>
                  <span className="cp mono" {...copy(physical)}>
                    {physical}
                  </span>
                </>
              ) : (
                <span className={`cl${display === 'physical' ? ' mono' : ''}`} {...copy(single)}>
                  {single || tr('(無名)')}
                </span>
              )}
              <span className="ctype mono" {...copy(typeLabel(c))}>
                {typeLabel(c)}
              </span>
              {/* NOT NULL sits at the far right; every row has the cell (empty if not NOT NULL) so the columns stay aligned. */}
              {anyNn && <span className="badges nn-cell">{c.notNull && !c.pk && <i className="badge nn">NN</i>}</span>}
            </div>
          )
        })}
        {hidden > 0 && (
          <div className="ent-more" title={tr('PK以外の{hidden}カラムを省略しています', { hidden })}>
            <span>…</span>
            <small>{tr('他{n}', { n: hidden })}</small>
          </div>
        )}
      </div>
    </div>
  )
}

type Vec = { x: number; y: number }

// Crow's-foot / bar marks, drawn pointing along `v` (the direction leaving the table).
// The options a sequence sets, one per line; defaults are not listed.
export function seqLines(e: Entity): string[] {
  const o = e.sequence
  const out = [
    o?.type && `AS ${o.type}`,
    o?.start && `START ${o.start}`,
    o?.increment && `INCREMENT ${o.increment}`,
    o?.min && `MIN ${o.min}`,
    o?.max && `MAX ${o.max}`,
    o?.cache && `CACHE ${o.cache}`,
    o?.cycle && 'CYCLE',
  ].filter(Boolean) as string[]
  return out.length ? out : [tr('(既定値)')]
}

function Mark({ kind, x, y, v }: { kind: EndKind; x: number; y: number; v: Vec }) {
  const angle = (Math.atan2(v.y, v.x) * 180) / Math.PI
  return (
    <g transform={`translate(${x},${y}) rotate(${angle})`}>
      {(kind === 'one' || kind === 'zero-one') && (
        <>
          <line x1={9} y1={-8} x2={9} y2={8} />
          {kind === 'one' ? <line x1={15} y1={-8} x2={15} y2={8} /> : <circle cx={19} cy={0} r={5} className="mark-hole" />}
        </>
      )}
      {(kind === 'one-many' || kind === 'many') && (
        <>
          <line x1={14} y1={0} x2={0} y2={-9} />
          <line x1={14} y1={0} x2={0} y2={0} />
          <line x1={14} y1={0} x2={0} y2={9} />
          {kind === 'many' ? <circle cx={21} cy={0} r={5} className="mark-hole" /> : <line x1={20} y1={-8} x2={20} y2={8} />}
        </>
      )}
    </g>
  )
}

const rectOf = (n: InternalNode) => ({
  x: n.internals.positionAbsolute.x,
  y: n.internals.positionAbsolute.y,
  w: n.measured.width ?? 210,
  h: n.measured.height ?? 90,
})

type Side = 'left' | 'right' | 'top' | 'bottom'
const SIDE: Record<Side, { v: Vec; pos: Position; opposite: Side }> = {
  left: { v: { x: -1, y: 0 }, pos: Position.Left, opposite: 'right' },
  right: { v: { x: 1, y: 0 }, pos: Position.Right, opposite: 'left' },
  top: { v: { x: 0, y: -1 }, pos: Position.Top, opposite: 'bottom' },
  bottom: { v: { x: 0, y: 1 }, pos: Position.Bottom, opposite: 'top' },
}

// Point on one side of a rect, shifted along that side by `off` (kept away from the corners).
function anchorOn(r: { x: number; y: number; w: number; h: number }, side: Side, off: number) {
  const clamp = (len: number) => Math.max(-len / 2 + 12, Math.min(len / 2 - 12, off))
  if (side === 'left') return { x: r.x, y: r.y + r.h / 2 + clamp(r.h) }
  if (side === 'right') return { x: r.x + r.w, y: r.y + r.h / 2 + clamp(r.h) }
  if (side === 'top') return { x: r.x + r.w / 2 + clamp(r.w), y: r.y }
  return { x: r.x + r.w / 2 + clamp(r.w), y: r.y + r.h }
}

function geometry(s: InternalNode, t: InternalNode, so = 0, to = 0) {
  const a = rectOf(s)
  const b = rectOf(t)
  const hgap = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w))
  const vgap = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h))
  // Leave from the sides that face each other; overlapping boxes loop out of the right side.
  let ss: Side
  let ts: Side
  if (hgap > 0 && hgap >= vgap) {
    ss = b.x > a.x ? 'right' : 'left'
    ts = SIDE[ss].opposite
  } else if (vgap > 0) {
    ss = b.y > a.y ? 'bottom' : 'top'
    ts = SIDE[ss].opposite
  } else {
    ss = 'right'
    ts = 'right'
  }
  const p1 = anchorOn(a, ss, so)
  const p2 = anchorOn(b, ts, to)
  const loop = ss === ts
  const bulge = Math.max(60, Math.abs(p2.y - p1.y) / 3)
  const [bezier, bx, by] = getBezierPath({
    sourceX: p1.x,
    sourceY: p1.y,
    sourcePosition: SIDE[ss].pos,
    targetX: p2.x,
    targetY: p2.y,
    targetPosition: SIDE[ts].pos,
  })
  return {
    sx: p1.x,
    sy: p1.y,
    tx: p2.x,
    ty: p2.y,
    sv: SIDE[ss].v,
    tv: SIDE[ts].v,
    path: loop ? `M${p1.x},${p1.y} C${p1.x + bulge},${p1.y} ${p2.x + bulge},${p2.y} ${p2.x},${p2.y}` : bezier,
    lx: loop ? (p1.x + p2.x) / 2 + bulge * 0.75 : bx,
    ly: loop ? (p1.y + p2.y) / 2 : by,
    loop,
  }
}

// The line as its look says. An ER line is a curve unless it is set otherwise: the curve that leaves the sides of the tables until it is bent,
// then one that passes the handle. A line that loops out of one side keeps its loop.
function shaped(g: ReturnType<typeof geometry>, r: Relation) {
  const shape: LineShape = r.shape === 'straight' || r.shape === 'elbow' ? r.shape : 'curve'
  const p1 = { x: g.sx, y: g.sy }
  const p2 = { x: g.tx, y: g.ty }
  // Sideways when the line leaves the left or the right side.
  const across = g.sv.x !== 0
  if (g.loop) return { shape, path: g.path, lx: g.lx, ly: g.ly, p1, p2, across }
  if (shape === 'straight') return { shape, path: `M${p1.x},${p1.y} L${p2.x},${p2.y}`, lx: (p1.x + p2.x) / 2, ly: (p1.y + p2.y) / 2, p1, p2, across }
  if (shape === 'elbow') {
    const f = r.elbowBend ?? 0.5
    if (across) {
      const mx = p1.x + (p2.x - p1.x) * f
      return { shape, path: `M${p1.x},${p1.y} H${mx} V${p2.y} H${p2.x}`, lx: mx, ly: (p1.y + p2.y) / 2, p1, p2, across }
    }
    const my = p1.y + (p2.y - p1.y) * f
    return { shape, path: `M${p1.x},${p1.y} V${my} H${p2.x} V${p2.y}`, lx: (p1.x + p2.x) / 2, ly: my, p1, p2, across }
  }
  if (r.curveBend === undefined) return { shape, path: g.path, lx: g.lx, ly: g.ly, p1, p2, across }
  const box = { cx: 0, cy: 0, w: 0, h: 0 }
  const ln = shapedLine('curve', box, box, p1, p2, 0, r.curveBend)
  return { shape, path: ln.d, lx: ln.mid.x, ly: ln.mid.y, p1, p2, across }
}

// The bend that makes the line pass `pt` (see shaped).
function bendTo(sh: ReturnType<typeof shaped>, pt: { x: number; y: number }) {
  if (sh.shape === 'curve') {
    const box = { cx: 0, cy: 0, w: 0, h: 0 }
    return bendAt('curve', box, box, sh.p1, sh.p2, pt)
  }
  const span = sh.across ? sh.p2.x - sh.p1.x : sh.p2.y - sh.p1.y
  if (!span) return 0.5
  const f = (sh.across ? pt.x - sh.p1.x : pt.y - sh.p1.y) / span
  return Math.round(Math.min(1, Math.max(0, f)) * 100) / 100
}

const pathBetween = (x1: number, y1: number, x2: number, y2: number, bend: number) => `M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}`

function RelationEdge({ id, source, target, data, selected }: EdgeProps<RelationRFEdge>) {
  const s = useInternalNode(source)
  const t = useInternalNode(target)
  const { screenToFlowPosition } = useReactFlow()
  const [drag, setDrag] = useState<{ end: End; x: number; y: number } | null>(null)
  // Where the pointer went down on an end dot; it is a drag only once it has moved away (a click or double click moves nothing).
  const down = useRef<{ x: number; y: number } | null>(null)
  const stop = () => {
    down.current = null
    markDropTarget(null)
    setDrag(null)
  }
  // However a drag ends (released off the grip, interrupted, the window loses focus), the dashed preview goes with it.
  useEffect(() => {
    if (!drag) return
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    window.addEventListener('blur', stop)
    return () => {
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      window.removeEventListener('blur', stop)
    }
    // eslint-disable-next-line
  }, [!!drag])
  if (!s || !t || !data) return null

  const g = geometry(s, t, data.so, data.to)
  const sh = shaped(g, data.relation)
  const c = endKinds(data.relation)
  const ends = [
    { end: 'from' as const, x: g.sx, y: g.sy },
    { end: 'to' as const, x: g.tx, y: g.ty },
  ]

  const TABLE = '.react-flow__node-entity'
  const move = (ev: ReactPointerEvent, end: End) => {
    const d = down.current
    if (!d || !ev.currentTarget.hasPointerCapture(ev.pointerId)) return
    if (!drag && Math.hypot(ev.clientX - d.x, ev.clientY - d.y) < 6) return
    if (!drag) data.onGrab?.()
    const p = screenToFlowPosition({ x: ev.clientX, y: ev.clientY })
    setDrag({ end, x: p.x, y: p.y })
    // The table the line would join is outlined while the pointer is over it.
    markDropTarget(boxAt(ev.clientX, ev.clientY, TABLE))
  }
  const up = (ev: ReactPointerEvent, end: End) => {
    const dragged = !!drag
    stop()
    if (!dragged) return
    const current = end === 'from' ? source : target
    const entityId = boxAt(ev.clientX, ev.clientY, TABLE)?.dataset.id ?? ''
    // Released on the table it already joins: nothing to move.
    if (entityId !== current) data.onReconnect(id, end, entityId)
  }

  const fixed = drag ? (drag.end === 'from' ? { x: g.tx, y: g.ty } : { x: g.sx, y: g.sy }) : null
  return (
    <g className={`rel${selected ? ' sel' : ''}`}>
      <BaseEdge path={sh.path} interactionWidth={44} style={{ ...(drag ? { opacity: 0.25 } : {}), ...(data.dashed ? { strokeDasharray: '7 5' } : {}) }} />
      <g className="marks">
        <Mark kind={c.from} x={g.sx} y={g.sy} v={g.sv} />
        <Mark kind={c.to} x={g.tx} y={g.ty} v={g.tv} />
      </g>
      {data.relation.label && (
        <text x={sh.lx} y={sh.ly - 8} className="rel-label">
          {data.relation.label}
        </text>
      )}
      {drag && fixed && <path className="rel-preview" d={pathBetween(fixed.x, fixed.y, drag.x, drag.y, 40)} />}
      {selected && !g.loop && sh.shape !== 'straight' && data.onBend && (
        <BendHandle at={{ x: sh.lx, y: sh.ly }} onMove={(pt) => data.onBend!(sh.shape, bendTo(sh, pt))} onReset={() => data.onBend!(sh.shape, undefined)} />
      )}
      <EdgeLabelRenderer>
        {ends.map((e) => (
          <div
            key={e.end}
            className={`grip nopan nodrag${selected ? ' on' : ''}`}
            style={{ transform: `translate(-50%, -50%) translate(${e.x}px, ${e.y}px)` }}
            onPointerDown={(ev) => {
              if (!selected) return
              ev.currentTarget.setPointerCapture(ev.pointerId)
              down.current = { x: ev.clientX, y: ev.clientY }
            }}
            onPointerMove={(ev) => move(ev, e.end)}
            onPointerUp={(ev) => up(ev, e.end)}
            onPointerCancel={stop}
            onLostPointerCapture={stop}
            // The dot is drawn inside the line: without this, letting go of it would count as a click on the line.
            onClick={(ev) => ev.stopPropagation()}
            onDoubleClick={(ev) => {
              ev.stopPropagation()
              data.onEndMenu(id, e.end, ev.clientX, ev.clientY)
            }}
          />
        ))}
      </EdgeLabelRenderer>
    </g>
  )
}

function clipToRect(r: { x: number; y: number; w: number; h: number }, to: { x: number; y: number }) {
  const cx = r.x + r.w / 2
  const cy = r.y + r.h / 2
  const dx = to.x - cx
  const dy = to.y - cy
  if (!dx && !dy) return { x: cx, y: cy }
  const k = 0.5 / Math.max(Math.abs(dx) / r.w, Math.abs(dy) / r.h)
  return { x: cx + dx * k, y: cy + dy * k }
}

function NoteLink({ source, target, data }: EdgeProps<NoteLinkEdge>) {
  const n = useInternalNode(source)
  const t = useInternalNode(target)
  const t2 = useInternalNode(data?.relTo ?? target)
  if (!n || !t || !t2 || !data) return null
  const nr = rectOf(n)
  const tr = rectOf(t)
  let end: { x: number; y: number }
  let dot = false
  if (data.kind === 'relation') {
    const g = geometry(t, t2, data.so, data.to)
    end = { x: g.lx, y: g.ly }
    dot = true
  } else {
    end = clipToRect(tr, { x: nr.x + nr.w / 2, y: nr.y + nr.h / 2 })
  }
  const start = clipToRect(nr, end)
  return <NoteLinkPath start={start} end={end} dot={dot} />
}

export const nodeTypes = { entity: EntityNode, note: NoteNode }
export const edgeTypes = { relation: RelationEdge, noteLink: NoteLink }
