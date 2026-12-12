import { BaseEdge, EdgeLabelRenderer, Handle, NodeResizeControl, Position, useInternalNode, type Edge, type EdgeProps, type InternalNode, type Node, type NodeProps } from '@xyflow/react'
import { labelAt, lookedLine, LookHandle, type LookData } from '../../board/BendHandle'
import { NoteLinkPath, NoteNode } from '../../board/notes'
import { tr } from '../../i18n'
import type { BoxLink, BoxNode } from '../../types'
import type { BoxKindDef, BoxLinkDef } from './kit'

export type BoxRFNode = Node<{ node: BoxNode; def: BoxKindDef; title: string; preview: string[]; holds: boolean; onResizeStart: () => void }, 'bx'>
export type BoxEnd = 'box' | 'round' | 'rhombus'
export type BoxRFEdge = Edge<{ link: BoxLink; def: BoxLinkDef; fromRound: BoxEnd; toRound: BoxEnd; parallel: boolean; look?: LookData }, 'bxlink'>
export type BoxNoteLinkEdge = Edge<{ noteId: string; targetId: string; kind: 'node' | 'link'; relTo?: string }, 'bxnotelink'>

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left]
const GAP = 8
const MARKS = new Set(['circle', 'final', 'diamond', 'bar', 'port'])

function BoxNodeView({ data, selected }: NodeProps<BoxRFNode>) {
  const { node: n, def: k } = data
  const handles = SIDES.map((s) => <Handle key={s} type="source" position={s} id={s} className="uc-handle" />)
  const sized = n.w > 0
  if (MARKS.has(k.shape))
    return (
      <div className={`bx bx-mark bx-${k.shape}`}>
        {handles}
        <i />
        {(data.title || k.shape === 'diamond') && <span>{data.title}</span>}
      </div>
    )
  if (k.shape === 'lane')
    return (
      <div className={`bx bx-lane sized${data.holds ? ' holds' : ''}`}>
        {selected && (
          // The same grip as a memo's: the bottom-right corner only.
          <NodeResizeControl className="note-grip" position="bottom-right" minWidth={240} minHeight={40} onResizeStart={data.onResizeStart}>
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M11 4L4 11 M11 8L8 11" />
            </svg>
          </NodeResizeControl>
        )}
        <div className="bx-head">
          <b>{data.title || tr('(無名)')}</b>
        </div>
        <i className="bx-lane-line" />
      </div>
    )
  if (k.shape === 'widget') {
    const text = data.title || k.label
    const rows = n.body.split('\n').map((l) => l.trim()).filter(Boolean)
    return (
      <div className={`bx bx-widget bx-w-${k.key}`} style={sized ? { width: '100%', height: '100%' } : { width: k.size?.width, minHeight: k.size?.height }}>
        {handles}
        {selected && (
          <NodeResizeControl className="note-grip" position="bottom-right" minWidth={40} minHeight={20} onResizeStart={data.onResizeStart}>
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path d="M11 4L4 11 M11 8L8 11" />
            </svg>
          </NodeResizeControl>
        )}
        {k.key === 'image' && (
          <svg className="bx-w-cross" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
            <path d="M0 0L100 100 M100 0L0 100" vectorEffect="non-scaling-stroke" />
          </svg>
        )}
        {k.key === 'checkbox' && <i className="bx-w-box" />}
        {k.key === 'tabs' ? (
          <div className="bx-w-tabrow">
            {(rows.length ? rows : [text]).map((r, i) => (
              <span key={i} className={i === 0 ? 'on' : ''}>
                {r}
              </span>
            ))}
          </div>
        ) : (
          <span className="bx-w-text">{text}</span>
        )}
        {k.key === 'select' && <em className="bx-w-caret">▾</em>}
        {k.key === 'list' && (
          <div className="bx-w-rows">
            {(rows.length ? rows : ['', '', '']).map((r, i) => (
              <div key={i}>{r}</div>
            ))}
          </div>
        )}
      </div>
    )
  }
  if (k.shape === 'actor')
    return (
      <div className="bx bx-actor">
        {handles}
        <svg viewBox="0 0 24 32" width="24" height="32" aria-hidden="true">
          <circle cx="12" cy="6" r="4" />
          <path d="M12 10v12 M4 15h16 M12 22l-6 8 M12 22l6 8" />
        </svg>
        <span>{data.title || tr('(無名)')}</span>
      </div>
    )
  if (k.shape === 'outline')
    return (
      <div className="bx bx-outlined">
        {handles}
        <svg className="bx-outline" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d={k.outline} vectorEffect="non-scaling-stroke" />
        </svg>
        <b className={k.edge === 'rhombus' ? 'wide' : ''}>{data.title || (k.nameless ? '' : tr('(無名)'))}</b>
      </div>
    )
  if (k.shape === 'icon')
    return (
      <div className="bx bx-iconed">
        {handles}
        <svg viewBox="0 0 24 24" width="44" height="44" aria-hidden="true">
          <path d={k.icon} />
        </svg>
        <span>{data.title || tr('(無名)')}</span>
        {n.body.trim() && <small>{n.body.trim()}</small>}
      </div>
    )
  const lines = n.body
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  return (
    <div className={`bx bx-${k.shape}${sized ? ' sized' : ''}${data.holds ? ' holds' : ''}`}>
      {handles}
      {selected && (k.holds || k.shape === 'frame') && (
        // The same grip as a memo's: the bottom-right corner only.
        <NodeResizeControl className="note-grip" position="bottom-right" minWidth={100} minHeight={44} onResizeStart={data.onResizeStart}>
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d="M11 4L4 11 M11 8L8 11" />
          </svg>
        </NodeResizeControl>
      )}
      {k.shape === 'package' && <i className="bx-tab" />}
      {k.tag && <b className="bx-tag">{k.tag}</b>}
      <div className="bx-head">
        {k.stereotype && <small>«{k.stereotype}»</small>}
        {n.stereotype.trim() && <small>{k.stereotypeLabel ? `${k.stereotypeLabel}: ${n.stereotype.trim()}` : `«${n.stereotype.trim()}»`}</small>}
        <b className={k.title === 'instance' ? 'under' : ''}>{data.title || tr('(無名)')}</b>
      </div>
      {lines.length > 0 && (
        <div className="bx-body">
          {lines.map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </div>
      )}
      {data.preview.length > 0 && (
        <div className="bx-preview">
          {data.preview.map((l, i) => (
            <div key={i}>{l}</div>
          ))}
        </div>
      )}
    </div>
  )
}

type Box = { cx: number; cy: number; w: number; h: number }
const boxOf = (n: InternalNode): Box => {
  const w = n.measured.width ?? 120
  const h = n.measured.height ?? 44
  return { cx: n.internals.positionAbsolute.x + w / 2, cy: n.internals.positionAbsolute.y + h / 2, w, h }
}

// Point where the line from the centre of `b` towards (tx, ty) leaves the box (a circle for a round mark).
function edgePoint(b: Box, end: BoxEnd, tx: number, ty: number) {
  const dx = tx - b.cx
  const dy = ty - b.cy
  if (!dx && !dy) return { x: b.cx, y: b.cy }
  const k = end === 'round' ? Math.min(b.w, b.h) / 2 / Math.hypot(dx, dy) : end === 'rhombus' ? 0.5 / (Math.abs(dx) / b.w + Math.abs(dy) / b.h) : 0.5 / Math.max(Math.abs(dx) / b.w, Math.abs(dy) / b.h)
  return { x: b.cx + dx * k, y: b.cy + dy * k }
}

function BoxLinkEdge({ id, source, target, data, selected }: EdgeProps<BoxRFEdge>) {
  const s = useInternalNode(source)
  const t = useInternalNode(target)
  if (!s || !t || !data) return null
  const { link, def, fromRound, toRound, parallel } = data
  const a = boxOf(s)
  const b = boxOf(t)
  const self = source === target
  const words = [def.word && `«${def.word}»`, link.label.trim()].filter(Boolean).join('\n')
  if (self) {
    const x = a.cx + a.w / 2
    const y = a.cy
    return (
      <g className={`uc-link${selected ? ' sel' : ''}${def.dashed ? ' dashed' : ''}`}>
        <BaseEdge path={`M${x},${y - 8} h28 v16 h-28`} interactionWidth={40} />
        {words && (
          <EdgeLabelRenderer>
            <div data-edge={id} className="uc-link-label bx-label" style={{ transform: `translate(0, -50%) translate(${x + 34}px, ${y}px)` }}>
              {words}
            </div>
          </EdgeLabelRenderer>
        )}
      </g>
    )
  }
  // A line back the other way lies beside this one: each keeps to its own side.
  const len = Math.hypot(b.cx - a.cx, b.cy - a.cy) || 1
  const side = parallel ? { x: (-(b.cy - a.cy) / len) * GAP, y: ((b.cx - a.cx) / len) * GAP } : { x: 0, y: 0 }
  const q1 = edgePoint(a, fromRound, b.cx, b.cy)
  const q2 = edgePoint(b, toRound, a.cx, a.cy)
  const p1 = { x: q1.x + side.x, y: q1.y + side.y }
  const p2 = { x: q2.x + side.x, y: q2.y + side.y }
  const { shape, ln } = lookedLine(data.look, a, b, p1, p2)
  const s1 = ln.start
  const s2 = ln.end
  const ang = ln.angle
  const back = (len: number, side: number) => `${s2.x - Math.cos(ang) * len + Math.sin(ang) * side},${s2.y - Math.sin(ang) * len - Math.cos(ang) * side}`
  // A word beside an end, along the way the line goes there (`th`: from the end into the line).
  const end = (at: { x: number; y: number }, th: number) => ({ x: at.x + Math.cos(th) * 16 - Math.sin(th) * 10, y: at.y + Math.sin(th) * 16 + Math.cos(th) * 10 })
  const e1 = end(s1, ln.startAngle)
  const e2 = end(s2, ln.angle + Math.PI)
  const mid = shape === 'straight' ? { x: ln.mid.x + side.x, y: ln.mid.y + side.y * 1.4 } : labelAt(ln.mid, shape, selected)
  return (
    <g className={`uc-link${selected ? ' sel' : ''}${def.dashed ? ' dashed' : ''}`}>
      <BaseEdge path={ln.d} interactionWidth={40} />
      {def.whole && (
        <polygon
          className={def.whole === 'shared' ? 'tri' : 'head'}
          points={[0, 1, 2, 3]
            .map((i) => {
              const th = ln.startAngle + Math.PI
              const len2 = [0, 8, 16, 8][i]
              const w = i === 1 ? 5 : i === 3 ? -5 : 0
              return `${s1.x - Math.cos(th) * len2 - Math.sin(th) * w},${s1.y - Math.sin(th) * len2 + Math.cos(th) * w}`
            })
            .join(' ')}
        />
      )}
      {def.head === 'open' && <polyline className="arrow" points={`${back(12, 6)} ${s2.x},${s2.y} ${back(12, -6)}`} />}
      {def.head === 'hollow' && <polygon className="tri" points={`${back(13, 7)} ${s2.x},${s2.y} ${back(13, -7)}`} />}
      {def.head === 'filled' && <polygon className="head" points={`${back(13, 7)} ${s2.x},${s2.y} ${back(13, -7)}`} />}
      <LookHandle look={data.look} shape={shape} selected={selected} a={a} b={b} p1={p1} p2={p2} at={ln.mid} />
      <EdgeLabelRenderer>
        {words && (
          <div data-edge={id} className="uc-link-label bx-label" style={{ transform: `translate(-50%, -50%) translate(${mid.x}px, ${mid.y}px)` }}>
            {words}
          </div>
        )}
        {link.fromEnd.trim() && (
          <div data-edge={id} className="uc-link-label" style={{ transform: `translate(-50%, -50%) translate(${e1.x}px, ${e1.y}px)` }}>
            {link.fromEnd.trim()}
          </div>
        )}
        {link.toEnd.trim() && (
          <div data-edge={id} className="uc-link-label" style={{ transform: `translate(-50%, -50%) translate(${e2.x}px, ${e2.y}px)` }}>
            {link.toEnd.trim()}
          </div>
        )}
      </EdgeLabelRenderer>
    </g>
  )
}

export function BoxNoteLink({ source, target, data }: EdgeProps<BoxNoteLinkEdge>) {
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
    end = { x: (tb.cx + b2.cx) / 2, y: (tb.cy + b2.cy) / 2 }
    dot = true
  } else end = edgePoint(tb, 'box', nb.cx, nb.cy)
  return <NoteLinkPath start={edgePoint(nb, 'box', end.x, end.y)} end={end} dot={dot} />
}

export const boxNodeTypes = { bx: BoxNodeView, note: NoteNode }
export const boxEdgeTypes = { bxlink: BoxLinkEdge, bxnotelink: BoxNoteLink }
