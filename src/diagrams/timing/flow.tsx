import { useState } from 'react'
import { createPortal } from 'react-dom'
import { BaseEdge, EdgeLabelRenderer, Handle, Position, useInternalNode, useStore, type Edge, type EdgeProps, type InternalNode, type Node, type NodeProps } from '@xyflow/react'
import { NoteNode } from '../../board/notes'
import { tr } from '../../i18n'
import type { TimingLine, TimingMessage } from '../../types'
import { BoxNoteLink } from '../box/flow'
import { stateAt, statesOf } from './model'
import { stateKey, useStateSel } from './States'

export type TimingRFNode = Node<{ line: TimingLine; ticks: number; unit: string; setState: (at: number, state: string) => void; connect: (to: string, at: number, until: number) => void }, 'tm'>
export type TimingRFEdge = Edge<{ message: TimingMessage; move: (at: number, until?: number) => void; relink: (end: 'from' | 'to', line: string) => void }, 'tmmsg'>

// The width of the column with the names, of the states, of one time step, and the height of one state.
export const NAME_W = 110
export const STATE_W = 90
export const TICK = 44
export const ROW = 26
const TOP = 8
const AXIS = 22
let suppressClick = false
const SIDES = [Position.Top, Position.Bottom]

const rowMid = (i: number) => TOP + i * ROW + ROW / 2
const timeX = (at: number) => NAME_W + STATE_W + at * TICK

function TimingNode({ data }: NodeProps<TimingRFNode>) {
  const { line: l, ticks } = data
  const pick = useStateSel()
  // Drawing a message: from a cell, drag to a cell of another lifeline (the arrow is slanted when it ends at a later moment).
  const [pull, setPull] = useState<{ x0: number; y0: number; x: number; y: number } | null>(null)
  const startPull = (e: React.PointerEvent, t: number) => {
    const x0 = e.clientX
    const y0 = e.clientY
    let moved = false
    const move = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return
      moved = true
      setPull({ x0, y0, x: ev.clientX, y: ev.clientY })
    }
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      setPull(null)
      if (!moved) return
      suppressClick = true
      setTimeout(() => (suppressClick = false), 0)
      const cell = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<SVGElement>('[data-tm-line]')
      const to = cell?.getAttribute('data-tm-line')
      if (to && to !== l.id) data.connect(to, t, Number(cell!.getAttribute('data-tm-t')))
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const states = statesOf(l)
  const w = timeX(ticks)
  const h = TOP + Math.max(1, states.length) * ROW
  // The step line: along each time step at its state, and up or down where the state changes.
  const at = (t: number) => Math.max(0, states.indexOf(stateAt(l, t)))
  let path = `M${timeX(0)},${rowMid(at(0))}`
  for (let t = 0; t < ticks; t++) {
    path += ` H${timeX(t + 1)}`
    if (t + 1 < ticks && at(t + 1) !== at(t)) path += ` V${rowMid(at(t + 1))}`
  }
  return (
    <div className="tm">
      {SIDES.map((s) => (
        <Handle key={s} type="source" position={s} id={s} className="uc-handle" />
      ))}
      <svg width={w + 24} height={h + AXIS} aria-label={l.name}>
        <rect className="tm-frame" x="0.75" y="0.75" width={w - 1.5} height={h - 1.5} />
        <line className="tm-frame" x1={NAME_W} y1="0" x2={NAME_W} y2={h} />
        <text className="tm-name" x="8" y={h / 2 + 5}>
          {l.name || tr('(無名)')}
        </text>
        {/* A state's name: a click chooses that state (its own icons and edit bubble, see ./States.tsx). */}
        {states.map((s, i) => {
          const chosen = pick?.sel?.lineId === l.id && pick.sel.i === i
          return (
            <g key={i}>
              <rect
                className={`tm-state-hit nodrag nopan${chosen ? ' sel' : ''}`}
                data-tm-state={stateKey({ lineId: l.id, i })}
                x={NAME_W + 2}
                y={TOP + i * ROW}
                width={STATE_W - 4}
                height={ROW}
                rx="4"
                onClick={(e) => {
                  e.stopPropagation()
                  pick?.choose({ lineId: l.id, i }, e.currentTarget)
                }}
              >
                <title>{tr('クリックして状態を選ぶ')}</title>
              </rect>
              <text className="tm-state" x={timeX(0) - 8} y={rowMid(i) + 4} textAnchor="end">
                {s}
              </text>
            </g>
          )
        })}
        {Array.from({ length: ticks + 1 }, (_, t) => (
          <g key={t}>
            <line className="tm-tick" x1={timeX(t)} y1="0" x2={timeX(t)} y2={h + 4} />
            <text className="tm-axis" x={timeX(t)} y={h + 16} textAnchor="middle">
              {t}
              {data.unit}
            </text>
          </g>
        ))}
        <path className="tm-line" d={path} />
        {/* A click on a cell: from that moment on, this lifeline is in that state. */}
        {states.flatMap((s, i) =>
          Array.from({ length: ticks }, (_, t) => (
            <rect
              key={`${i}:${t}`}
              className="tm-cell nodrag nopan"
              x={timeX(t)}
              y={TOP + i * ROW}
              width={TICK}
              height={ROW}
              data-tm-line={l.id}
              data-tm-t={t}
              onPointerDown={(e) => startPull(e, t)}
              onClick={(e) => {
                e.stopPropagation()
                if (suppressClick) return
                data.setState(t, s)
              }}
            >
              <title>{`${t}${data.unit}: ${s}`}</title>
            </rect>
          )),
        )}
      </svg>
      {pull &&
        createPortal(
          <svg style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: 50 }}>
            <line x1={pull.x0} y1={pull.y0} x2={pull.x} y2={pull.y} stroke="var(--accent)" strokeWidth="2" strokeDasharray="5 4" />
          </svg>,
          document.body,
        )}
    </div>
  )
}

// A message runs from the state of one lifeline to that of the other, at its moment.
const yOf = (n: InternalNode, at: number) => {
  const l = (n.data as { line: TimingLine }).line
  return n.internals.positionAbsolute.y + rowMid(Math.max(0, statesOf(l).indexOf(stateAt(l, at))))
}

function TimingMessageEdge({ id, source, target, data, selected }: EdgeProps<TimingRFEdge>) {
  const s = useInternalNode(source)
  const t = useInternalNode(target)
  const zoom = useStore((z) => z.transform[2])
  if (!s || !t || !data) return null
  const m = data.message
  const x1 = s.internals.positionAbsolute.x + timeX(m.at)
  const end = m.until ?? m.at
  const x2 = t.internals.positionAbsolute.x + timeX(end)
  const y1 = yOf(s, m.at)
  const y2 = yOf(t, end)
  const drag = (e: React.PointerEvent, part: 'both' | 'start' | 'end') => {
    e.stopPropagation()
    const x0 = e.clientX
    const move = (ev: PointerEvent) => {
      const d = (ev.clientX - x0) / zoom / TICK
      const r = (v: number) => Math.max(0, ev.altKey ? Math.round(v * 10) / 10 : Math.round(v))
      if (part === 'end') data.move(m.at, r(end + d) > m.at ? r(end + d) : undefined)
      else if (part === 'start') {
        const at = r(m.at + d)
        data.move(at, end > at ? end : undefined)
      }
      else {
        const at = r(m.at + d)
        data.move(at, m.until !== undefined ? at + (m.until - m.at) : undefined)
      }
    }
    // Let go over another lifeline: that end now goes there (an end moves in time sideways, and to another line up or down).
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      if (part === 'both') return
      const cell = document.elementsFromPoint(ev.clientX, ev.clientY).find((x) => x.hasAttribute('data-tm-line'))
      const line = cell?.getAttribute('data-tm-line')
      const cur = part === 'start' ? m.from : m.to
      if (line && line !== cur) data.relink(part === 'start' ? 'from' : 'to', line)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  const ang = Math.atan2(y2 - y1, x2 - x1)
  const back = (side: number) => `${x2 - Math.cos(ang) * 12 + Math.sin(ang) * side},${y2 - Math.sin(ang) * 12 - Math.cos(ang) * side}`
  return (
    <g className={`uc-link${selected ? ' sel' : ''}`}>
      <BaseEdge path={`M${x1},${y1} L${x2},${y2}`} interactionWidth={40} />
      <polyline className="arrow" points={`${back(6)} ${x2},${y2} ${back(-6)}`} />
      {/* Dragging the arrow along the axis moves it in time (whole steps; Alt: tenths); its head, only the arrival (a slanted arrow). */}
      <path className="tm-msg-grip nopan nodrag" d={`M${x1},${y1} L${x2},${y2}`} onPointerDown={(e) => drag(e, 'both')} />
      <circle className="tm-msg-dot" cx={x1} cy={y1} r={selected ? 6 : 3.5} />
      {selected && <circle className="tm-msg-dot" cx={x2} cy={y2} r="6" />}
      <circle className="tm-msg-head nopan nodrag" cx={x1} cy={y1} r="10" onPointerDown={(e) => drag(e, 'start')}>
        <title>{tr('送信の時刻を動かす(別のライフラインで離すと、つなぎ替え)')}</title>
      </circle>
      <circle className="tm-msg-head nopan nodrag" cx={x2} cy={y2} r="10" onPointerDown={(e) => drag(e, 'end')}>
        <title>{tr('到着の時刻を動かす(別のライフラインで離すと、つなぎ替え)')}</title>
      </circle>
      {m.label.trim() && (
        <EdgeLabelRenderer>
          <div data-edge={id} className="uc-link-label" style={{ transform: `translate(4px, -50%) translate(${(x1 + x2) / 2}px, ${(y1 + y2) / 2}px)` }}>
            {m.label.trim()}
          </div>
        </EdgeLabelRenderer>
      )}
    </g>
  )
}

export const timingNodeTypes = { tm: TimingNode, note: NoteNode }
export const timingEdgeTypes = { tmmsg: TimingMessageEdge, tmnotelink: BoxNoteLink }
