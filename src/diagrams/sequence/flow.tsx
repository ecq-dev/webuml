import { useItemKeys, useReleaseOnPressAway } from '../../board/itemKeys'
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { BaseEdge, EdgeLabelRenderer, Handle, Position, useInternalNode, useStore, type Edge, type EdgeProps, type InternalNode, type Node, type NodeProps } from '@xyflow/react'
import type { Fragment, Participant, SequenceMessage } from '../../types'
import { IconBar } from '../../board/IconBar'
import { tr } from '../../i18n'
import { NoteLinkPath, NoteNode, type NoteRFNode } from '../../board/notes'
import { barAt, KIND_NAME, rowShifts, type Bar } from './model'

// Distances on the lifelines: the first message lies GAP below the head, the next ones STEP apart.
export const GAP = 36
export const STEP = 32
// Height of message `index` below the head (`shift` is the room the fragments add, see `rowShifts`).
export const rowY = (index: number, shift?: number[]) => {
  if (!shift?.length) return GAP + index * STEP
  // A place between two messages (a bar's end set by hand) lies between their rooms too.
  const at = (k: number) => shift[Math.max(0, Math.min(shift.length - 1, k))]
  const i = Math.floor(index)
  return GAP + index * STEP + at(i) + (at(i + 1) - at(i)) * (index - i)
}
const LOOP_W = 32
const LOOP_H = 16
// A bar's height: from a little above the call to a little below the return. The bar of a message to itself also holds the loop of the arrow.
const barHeight = (b: Bar, shift?: number[]) => Math.max(rowY(b.end, shift) - rowY(b.start, shift) + 20, b.caller === b.participant ? LOOP_H + 20 : 0)
// Activation bars: BAR_W wide, a sub-process shifted BAR_SHIFT to the right.
const BAR_W = 12
const BAR_SHIFT = 6
// The length of a message that ends in a dot in the open.
const OPEN_LEN = 64

export type SeqRFNode = Node<
  {
    participant: Participant
    messages: number
    shift: number[]
    // How far below its box the lifeline's row 0 lies: a participant created in the middle has its box lower, so the rows are counted from there.
    drop: number
    // Where the lifeline ends in a cross (the message that destroys it), when it does.
    died?: number
    bars: Bar[]
    // Messages that run across this participant's lifeline (neither from nor to it): drawn again over its bars, so they stay in front.
    crossings: { index: number; kind: SequenceMessage['kind'] }[]
    setSpan: (key: string, start: number, end: number) => void
    resetSpan: (key: string) => void
    addSelf: (place: number) => void
    hasSpan: (key: string) => boolean
  },
  'seqp'
>
export type SeqRFEdge = Edge<{ message: SequenceMessage; index: number; shift: number[] }, 'seqmsg'>
export type SeqNoteLinkEdge = Edge<
  {
    noteId: string
    targetId: string
    kind: 'node' | 'link'
    relTo?: string
    index?: number
  },
  'seqnotelink'
>
export type SeqAnyNode = SeqRFNode | NoteRFNode

// The activation bar that is selected (at most one in the app); it shows grips to change its length.
let selectedBar: string | null = null
const barListeners = new Set<() => void>()
const selectBar = (key: string | null) => {
  if (key === selectedBar) return
  selectedBar = key
  barListeners.forEach((l) => l())
}
const useSelectedBar = () =>
  useSyncExternalStore(
    (cb) => {
      barListeners.add(cb)
      return () => barListeners.delete(cb)
    },
    () => selectedBar,
  )

function SeqParticipant({ data }: NodeProps<SeqRFNode>) {
  const p = data.participant
  const transform = useStore((s) => s.transform)
  const zoom = transform[2]
  const picked = useSelectedBar()
  const barsRef = useRef<HTMLDivElement>(null)
  // A bar being stretched shows its new length at once; the change is saved when the grip is let go.
  const [drag, setDrag] = useState<{
    key: string
    start: number
    end: number
  } | null>(null)
  const bars = data.bars.map((b) => (drag && drag.key === b.key ? { ...b, start: drag.start, end: drag.end } : b))
  const mine = bars.some((b) => b.key === picked)
  // The lifeline runs from the box down to the last message (or to the cross), the rows counted from the top of the diagram.
  const lifeHeight = (data.died !== undefined ? rowY(data.died, data.shift) : rowY(data.messages, data.shift) + 24) - data.drop
  // Anywhere else, or Escape, lets go of the bar; Delete gives it back its automatic length.
  useReleaseOnPressAway(mine, '.seq-grip, .seq-lifehandle, .quick', () => selectBar(null))
  useItemKeys(mine, {
    remove: picked
      ? () => {
          data.resetSpan(picked)
          selectBar(null)
        }
      : undefined,
    release: () => selectBar(null),
  })
  // The icons of the selected bar sit above it, in the stage (not inside the zoomed node), and follow it when the view moves.
  const chosen = bars.find((b) => b.key === picked)
  const [at, setAt] = useState<{ x: number; y: number; stage: Element } | null>(null)
  useLayoutEffect(() => {
    const stage = barsRef.current?.closest('.uc-stage')
    const el = chosen && barsRef.current?.querySelector('.seq-bar.sel')
    if (!stage || !el) return setAt(null)
    const s = stage.getBoundingClientRect()
    const r = el.getBoundingClientRect()
    setAt({ x: r.left - s.left + r.width / 2, y: r.top - s.top, stage })
    // eslint-disable-next-line
  }, [chosen?.key, chosen?.start, chosen?.end, chosen?.level, transform, data.participant.x])
  // A click on the lifeline where a bar stands selects the bar (otherwise it is a click on the participant).
  const pick = (e: React.MouseEvent) => {
    const r = barsRef.current?.getBoundingClientRect()
    if (!r) return
    const x = (e.clientX - r.left) / zoom
    const y = (e.clientY - r.top) / zoom
    const hit = bars.filter((b) => y >= rowY(b.start, data.shift) - 10 - data.drop && y <= rowY(b.start, data.shift) - 10 - data.drop + barHeight(b, data.shift) && Math.abs(x - b.level * BAR_SHIFT) <= BAR_W).sort((a, b) => b.level - a.level)[0]
    if (!hit) return
    e.stopPropagation()
    selectBar(hit.key)
  }
  const grip = (e: React.PointerEvent, b: Bar, which: 'top' | 'bottom') => {
    e.stopPropagation()
    e.preventDefault()
    const y0 = e.clientY
    let next = { start: b.start, end: b.end }
    const move = (ev: PointerEvent) => {
      // Free height: a twelfth of a step at a time, with a pull to the messages themselves.
      const snap = (v: number) => (Math.abs(v - Math.round(v)) < 0.1 ? Math.round(v) : Math.round(v * 12) / 12)
      const d = (ev.clientY - y0) / zoom / STEP
      next =
        which === 'top'
          ? {
              start: snap(Math.max(-0.5, Math.min(b.end, b.start + d))),
              end: b.end,
            }
          : {
              start: b.start,
              end: snap(Math.max(b.start, Math.min(data.messages - 0.5, b.end + d))),
            }
      setDrag({ key: b.key, ...next })
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      // The click that follows a drag of the grip must not select the participant.
      const swallow = (e: Event) => e.stopPropagation()
      window.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 50)
      setDrag(null)
      if (next.start !== b.start || next.end !== b.end) data.setSpan(b.key, next.start, next.end)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up, { once: true })
  }
  return (
    <div className={`seq-p seq-${p.kind}`}>
      {/* Arrows start on the lifeline only; the head just takes an arrow dropped on it. */}
      <Handle type="source" position={Position.Top} id="head" className="seq-headhandle" isConnectableStart={false} />
      {p.kind === 'actor' && (
        <svg viewBox="0 0 24 32" width="24" height="32" aria-hidden="true">
          <circle cx="12" cy="6" r="4" />
          <path d="M12 10v12 M4 15h16 M12 22l-6 8 M12 22l6 8" />
        </svg>
      )}
      <span className={p.kind === 'actor' ? 'seq-name' : 'seq-box'}>{p.name || KIND_NAME(p.kind)}</span>
      <i className="seq-life" style={{ height: lifeHeight }} />
      {data.died !== undefined && (
        <svg className="seq-end" viewBox="0 0 20 20" width="20" height="20" style={{ top: `calc(100% + ${lifeHeight - 10}px)` }} aria-hidden="true">
          <path d="M3 3l14 14 M17 3L3 17" />
        </svg>
      )}
      {chosen &&
        at &&
        createPortal(
          // The portal is still a child of the participant for React events: keep clicks on the icons from selecting it.
          <div style={{ display: 'contents' }} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
            <IconBar
              x={at.x}
              y={at.y}
              onClose={() => selectBar(null)}
              paint={[chosen.key]}
              items={[
                {
                  key: 'self',
                  label: tr('自分へのメッセージ'),
                  path: 'M5 5h11v9H9 M12 11l-3 3 3 3',
                  onClick: () => data.addSelf(chosen.start),
                },
                ...(data.hasSpan(chosen.key)
                  ? [
                      {
                        key: 'auto',
                        label: tr('長さを自動に戻す'),
                        path: 'M4 12a8 8 0 0114-5 M18 3v4h-4 M20 12a8 8 0 01-14 5 M6 21v-4h4',
                        onClick: () => (data.resetSpan(chosen.key), selectBar(null)),
                      },
                    ]
                  : []),
              ]}
            />
          </div>,
          at.stage,
        )}
      <div className="seq-bars" ref={barsRef}>
        {bars.map((b) => (
          <i
            key={b.key}
            data-obj={b.key}
            className={`seq-bar${b.key === picked ? ' sel' : ''}`}
            style={{
              top: rowY(b.start, data.shift) - 10 - data.drop,
              height: barHeight(b, data.shift),
              left: b.level * BAR_SHIFT - BAR_W / 2,
            }}
          >
            {b.key === picked && (
              <>
                <b className="seq-grip top nodrag nopan" onPointerDown={(e) => grip(e, b, 'top')} />
                <b className="seq-grip bottom nodrag nopan" onPointerDown={(e) => grip(e, b, 'bottom')} />
              </>
            )}
          </i>
        ))}
        {bars.flatMap((b) =>
          data.crossings
            .filter((c) => c.index >= b.start && c.index <= b.end)
            .map((c) => <i key={`${b.key}:${c.index}`} className={`seq-cross${c.kind === 'return' ? ' dashed' : ''}`} style={{ top: rowY(c.index, data.shift) - 1 - data.drop, left: b.level * BAR_SHIFT - BAR_W / 2, width: BAR_W }} />),
        )}
      </div>
      {/* Drag from anywhere on the dotted line: the message starts at that height. */}
      <Handle type="source" position={Position.Bottom} id="life" className="seq-lifehandle" style={{ height: lifeHeight }} onClick={pick} />
    </div>
  )
}

type Box = { cx: number; top: number; w: number; h: number }
// How far below its box a participant's row 0 lies (see `drop` of the node data).
const dropOf = (n: InternalNode) => (n.data as { drop?: number }).drop ?? 0
const boxOf = (n: InternalNode): Box => {
  const w = n.measured.width ?? 120
  const h = n.measured.height ?? 44
  return {
    cx: n.internals.positionAbsolute.x + w / 2,
    top: n.internals.positionAbsolute.y,
    w,
    h,
  }
}
const lineY = (b: Box, index: number, shift?: number[], drop = 0) => b.top + b.h + rowY(index, shift) - drop
// The place in the list of the message nearest to a height (the head of the starting participant ends at `headBottom`).
export const slotAt = (y: number, headBottom: number, d?: { messages: unknown[]; fragments: Fragment[] }) => {
  if (!d) return Math.round((y - headBottom - GAP) / STEP)
  const shift = rowShifts(d.messages as SequenceMessage[], d.fragments)
  const n = d.messages.length
  let best = 0
  for (let i = 1; i <= n; i++) if (Math.abs(y - headBottom - rowY(i, shift)) < Math.abs(y - headBottom - rowY(best, shift))) best = i
  return best
}

function SeqMessageEdge({ id, source, target, data, selected }: EdgeProps<SeqRFEdge>) {
  const s = useInternalNode(source)
  const t = useInternalNode(target)
  if (!s || !t || !data) return null
  const a = boxOf(s)
  const b = boxOf(t)
  const m = data.message
  const y = lineY(a, data.index, data.shift, dropOf(s))
  // Found / lost messages have one end in the open (a dot); `target` only tells the side.
  const outer = m.kind === 'found' || m.kind === 'lost'
  const self = source === target && !outer
  // The arrow touches the edge of the activation bar it starts from / arrives at, not the lifeline.
  const sb: Bar[] = (s.data as { bars?: Bar[] }).bars ?? []
  const tb: Bar[] = (t.data as { bars?: Bar[] }).bars ?? []
  const from = barAt(sb, source, data.index)
  const to = barAt(tb, target, data.index)
  const off = (bar?: Bar) => (bar ? bar.level * BAR_SHIFT : 0)
  const half = (bar?: Bar) => (bar ? BAR_W / 2 : 0)
  const dir0 = self ? -1 : Math.sign(b.cx + off(to) - (a.cx + off(from))) || 1
  let x1 = self ? a.cx + off(from) + half(from) : a.cx + off(from) + dir0 * half(from)
  // A created lifeline is reached at the edge of its box.
  let x2 = self ? a.cx + off(to) + half(to) : m.kind === 'create' ? b.cx - dir0 * (b.w / 2) : b.cx + off(to) - dir0 * half(to)
  // Found: from a dot to the lifeline; lost: from the lifeline to a dot.
  if (m.kind === 'found') x1 = b.cx + off(to) - dir0 * (half(to) + OPEN_LEN)
  else if (m.kind === 'lost') x2 = a.cx + off(from) + dir0 * (half(from) + OPEN_LEN)
  const dir = self ? -1 : dir0
  const ey = self ? y + LOOP_H : y
  const path = self ? `M${x1},${y} h${LOOP_W} v${LOOP_H} H${x2 + 8}` : `M${x1},${y} H${x2 - dir * (m.kind === 'lost' ? 7 : 8)}`
  const open = m.kind !== 'sync' && m.kind !== 'found' && m.kind !== 'lost'
  const head = m.kind === 'lost' ? '' : open ? `M${x2 - dir * 10},${ey - 5} L${x2},${ey} L${x2 - dir * 10},${ey + 5}` : `M${x2},${ey} L${x2 - dir * 10},${ey - 5} L${x2 - dir * 10},${ey + 5} Z`
  // Every message carries its order from 1.
  const label = `${data.index + 1}: ${m.label.trim()}`.trim()
  return (
    <g className={`uc-link nopan${selected ? ' sel' : ''}${m.kind === 'return' || m.kind === 'create' ? ' dashed' : ''}`}>
      <BaseEdge path={path} interactionWidth={40} />
      {head && <path className={open ? 'head open' : 'head'} d={head} />}
      {m.kind === 'found' && <circle className="seq-dot" cx={x1} cy={y} r="4.5" />}
      {m.kind === 'lost' && <circle className="seq-dot" cx={x2} cy={y} r="4.5" />}
      {label && (
        <EdgeLabelRenderer>
          <div data-edge={id}
            className="uc-link-label seq-label"
            style={{
              transform: self ? `translate(0, -50%) translate(${x1 + LOOP_W + 6}px, ${y + LOOP_H / 2}px)` : `translate(-50%, -100%) translate(${(x1 + x2) / 2}px, ${y - 2}px)`,
            }}
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </g>
  )
}

function SeqNoteLink({ source, target, data }: EdgeProps<SeqNoteLinkEdge>) {
  const n = useInternalNode(source)
  const t = useInternalNode(target)
  const t2 = useInternalNode(data?.relTo ?? target)
  const shift = useStore((st) => (st.edgeLookup.get(data?.targetId ?? '')?.data as { shift?: number[] } | undefined)?.shift)
  if (!n || !t || !t2 || !data) return null
  const nb = n.measured.width
    ? {
        cx: n.internals.positionAbsolute.x + (n.measured.width ?? 0) / 2,
        cy: n.internals.positionAbsolute.y + (n.measured.height ?? 0) / 2,
      }
    : { cx: 0, cy: 0 }
  const tb = boxOf(t)
  let end: { x: number; y: number }
  let dot = false
  if (data.kind === 'link') {
    end = { x: (tb.cx + boxOf(t2).cx) / 2, y: lineY(tb, data.index ?? 0, shift, dropOf(t)) }
    dot = true
  } else {
    const dx = nb.cx - tb.cx
    const dy = nb.cy - (tb.top + tb.h / 2)
    const k = dx || dy ? 0.5 / Math.max(Math.abs(dx) / tb.w, Math.abs(dy) / tb.h) : 0
    end = { x: tb.cx + dx * k, y: tb.top + tb.h / 2 + dy * k }
  }
  return <NoteLinkPath start={{ x: nb.cx, y: nb.cy }} end={end} dot={dot} />
}

export const seqNodeTypes = { seqp: SeqParticipant, note: NoteNode }
export const seqEdgeTypes = {
  seqmsg: SeqMessageEdge,
  seqnotelink: SeqNoteLink,
}
