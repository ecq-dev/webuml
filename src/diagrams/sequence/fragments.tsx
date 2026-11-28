import { useItemKeys, useReleaseOnPressAway } from '../../board/itemKeys'
import { useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { ViewportPortal, useReactFlow, useStore } from '@xyflow/react'
import { IconBar } from '../../board/IconBar'
import { Bubble, Header } from '../../ui'
import { tr } from '../../i18n'
import type { Fragment, FragmentOp, Participant, SequenceDiagram, SequenceMessage, Project } from '../../types'
import { DiagramLinkField } from '../../board/DiagramLinkField'
import { rowY } from './flow'
import { fragmentSpan, fragmentTitle, FRAGMENT_OPS, GUARD_NAME, MULTI_OPERAND, OP_HINT, PAD_CLOSE, PAD_OPEN, rowShifts } from './model'

// Combined fragments: a frame around a run of messages, with the operator in its corner and, for alt / par, dashed lines between the operands.
// They are drawn over the canvas (a viewport portal), from the places of their messages and the participants those touch.

const PAD = 48
const NEST = 12

// The fragment that is chosen (at most one in the app), and whether its panel is open.
let selected: string | null = null
let editing = false
const listeners = new Set<() => void>()
const change = (id: string | null, open = false) => {
  if (id === selected && open === editing) return
  selected = id
  editing = open
  listeners.forEach((l) => l())
}
const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => listeners.delete(cb)
}
export const selectFragment = (id: string | null) => change(id)

// A reference shows the name of the other diagram as it is; the others show their condition in brackets.
const guardText = (g: string, op?: FragmentOp) => (g.trim() ? (op === 'ref' ? g.trim() : `[${g.trim()}]`) : '')

type Layout = { f: Fragment; start: number; end: number; cuts: number[]; x: number; y: number; w: number; h: number; depth: number }

const FRAGMENT_ICON: Record<FragmentOp, string> = {
  alt: 'M4 5h16v14H4z M4 12h16',
  opt: 'M4 5h16v14H4z M9 10l3 3 3-3',
  loop: 'M4 5h16v14H4z M15 9a3.5 3.5 0 10.5 4 M16 7v3h-3',
  par: 'M4 5h16v14H4z M12 5v14',
  break: 'M4 5h16v14H4z M8 9l8 6 M16 9l-8 6',
  critical: 'M4 5h16v14H4z M9 12h6',
  ref: 'M4 5h16v14H4z M9 12h6 M13 9l3 3-3 3',
}
export const FRAGMENT_CHOICES = FRAGMENT_OPS.map((op) => ({ key: op, label: op, icon: FRAGMENT_ICON[op] }))

// How far above the first message the frame starts (room for the tag), and the dashed line above its message (room for the condition).
const TOP_GAP = 46
const CUT_GAP = 50

export function FragmentLayer({ project, openDiagram, diagram, nodes, edges, dims, edit }: { project: Project; openDiagram: (id: string) => void; diagram: SequenceDiagram; nodes: Participant[]; edges: SequenceMessage[]; dims: Record<string, { width: number; height: number }>; edit: (fn: (d: SequenceDiagram) => SequenceDiagram) => void }) {
  const pick = useSyncExternalStore(subscribe, () => selected)
  const open = useSyncExternalStore(subscribe, () => editing)
  const transform = useStore((s) => s.transform)
  const domNode = useStore((s) => s.domNode)
  const { flowToScreenPosition } = useReactFlow()
  const zoom = transform[2]
  // A grip being dragged shows its new place at once; it is saved when let go.
  const [drag, setDrag] = useState<{ id: string; start?: number; end?: number; cut?: { k: number; at: number } } | null>(null)

  const cx = (p: Participant) => p.x + (dims[p.id]?.width ?? 120) / 2
  const headBottom = nodes.length ? Math.min(...nodes.map((p) => dims[p.id]?.height ?? 44)) : 44
  const shift = rowShifts(edges, diagram.fragments)
  const yOf = (i: number) => headBottom + rowY(i, shift)
  // The message row nearest to a height.
  const near = (y: number) => edges.reduce((best, _m, i) => (Math.abs(yOf(i) - y) < Math.abs(yOf(best) - y) ? i : best), 0)
  const byId = new Map(nodes.map((p) => [p.id, p]))

  const spans = diagram.fragments.flatMap((f) => {
    const s = fragmentSpan(f, edges)
    if (!s) return []
    if (drag && drag.id === f.id) {
      const start = drag.start ?? s.start
      const end = drag.end ?? s.end
      const cuts = s.cuts.map((c, k) => (drag.cut && drag.cut.k === k ? drag.cut.at : c))
      return [{ f, start, end, cuts }]
    }
    return [{ f, ...s }]
  })
  const layouts: Layout[] = spans.flatMap(({ f, start, end, cuts }) => {
    const touched = new Set<string>()
    edges.slice(start, end + 1).forEach((m) => (touched.add(m.from), touched.add(m.to)))
    if (f.from) touched.add(f.from)
    if (f.to) touched.add(f.to)
    const xs = [...touched].flatMap((id) => (byId.get(id) ? [cx(byId.get(id)!)] : []))
    if (!xs.length) return []
    const self = edges.slice(start, end + 1).some((m) => m.from === m.to)
    const depth = spans.filter((o) => o.f !== f && o.start <= start && end <= o.end && (o.start < start || o.end > end || spans.indexOf(o) < spans.findIndex((x) => x.f === f))).length
    const left = Math.min(...xs) - PAD + depth * NEST
    const right = Math.max(...xs) + PAD + (self ? 40 : 0) - depth * NEST
    // Frames that open (close) at the same message are stacked: the outer one is further out, by the room `rowShifts` left.
    const opening = spans.filter((o) => o.start === start).sort((a, b) => b.end - a.end || spans.indexOf(a) - spans.indexOf(b))
    const closing = spans.filter((o) => o.end === end).sort((a, b) => b.start - a.start || spans.indexOf(b) - spans.indexOf(a))
    const top = yOf(start) - TOP_GAP - (opening.length - 1 - opening.findIndex((o) => o.f === f)) * PAD_OPEN
    const bottom = yOf(end) + (self && edges[end].from === edges[end].to ? 30 : 14) + closing.findIndex((o) => o.f === f) * PAD_CLOSE
    return [{ f, start, end, cuts, x: left, y: top, w: right - left, h: bottom - top, depth }]
  })

  const update = (id: string, fn: (f: Fragment) => Fragment) => edit((d) => ({ ...d, fragments: d.fragments.map((f) => (f.id === id ? fn(f) : f)) }))
  const remove = (id: string) => {
    edit((d) => ({ ...d, fragments: d.fragments.filter((f) => f.id !== id) }))
    change(null)
  }
  const addOperand = (f: Fragment) => {
    const s = fragmentSpan(f, edges)
    if (!s) return
    // Split the longest operand in the middle.
    const bounds = [s.start, ...s.cuts, s.end + 1]
    let best = -1
    for (let k = 0; k + 1 < bounds.length; k++) if (bounds[k + 1] - bounds[k] >= 2 && (best < 0 || bounds[k + 1] - bounds[k] > bounds[best + 1] - bounds[best])) best = k
    if (best < 0) return
    const at = bounds[best] + Math.floor((bounds[best + 1] - bounds[best]) / 2)
    update(f.id, (x) => ({ ...x, operands: [x.operands[0], ...[...x.operands.slice(1), { guard: '', start: edges[at].id }].sort((a, b) => edges.findIndex((m) => m.id === a.start) - edges.findIndex((m) => m.id === b.start))] }))
  }
  const canAdd = (f: Fragment) => {
    const s = fragmentSpan(f, edges)
    if (!s || !MULTI_OPERAND.includes(f.op)) return false
    const bounds = [s.start, ...s.cuts, s.end + 1]
    return bounds.some((b, k) => k + 1 < bounds.length && bounds[k + 1] - b >= 2)
  }

  // Anywhere else, or Escape, lets go of it; Delete removes it.
  useReleaseOnPressAway(!!pick, '.seq-frag, .quick, .col-bubble', () => change(null))
  useItemKeys(!!pick, { remove: () => pick && remove(pick), release: () => change(null) })

  // Dragging a grip moves an edge of the frame (or a dashed line) by whole messages.
  const grip = (e: React.PointerEvent, l: Layout, what: 'top' | 'bottom' | { cut: number }) => {
    e.stopPropagation()
    e.preventDefault()
    const y0 = e.clientY
    const last = Math.max(0, edges.length - 1)
    let next = { start: l.start, end: l.end, cut: typeof what === 'object' ? l.cuts[what.cut] : 0 }
    const move = (ev: PointerEvent) => {
      const dy = (ev.clientY - y0) / zoom
      if (what === 'top') next = { ...next, start: Math.max(0, Math.min(l.end, near(yOf(l.start) + dy))) }
      else if (what === 'bottom') next = { ...next, end: Math.max(l.start, Math.min(last, near(yOf(l.end) + dy))) }
      else {
        const lo = (what.cut > 0 ? l.cuts[what.cut - 1] : l.start) + 1
        const hi = what.cut + 1 < l.cuts.length ? l.cuts[what.cut + 1] - 1 : l.end
        next = { ...next, cut: Math.max(lo, Math.min(hi, near(yOf(l.cuts[what.cut]) + dy))) }
      }
      setDrag({ id: l.f.id, ...(what === 'top' ? { start: next.start } : what === 'bottom' ? { end: next.end } : { cut: { k: what.cut, at: next.cut } }) })
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      const swallow = (ev: Event) => ev.stopPropagation()
      window.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', swallow, { capture: true }), 50)
      setDrag(null)
      if (what === 'top' && next.start !== l.start) update(l.f.id, (f) => ({ ...f, start: edges[next.start].id }))
      else if (what === 'bottom' && next.end !== l.end) update(l.f.id, (f) => ({ ...f, end: edges[next.end].id }))
      else if (typeof what === 'object' && next.cut !== l.cuts[what.cut]) update(l.f.id, (f) => ({ ...f, operands: f.operands.map((o, i) => (i === what.cut + 1 ? { ...o, start: edges[next.cut].id } : o)) }))
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up, { once: true })
  }

  const chosen = layouts.find((l) => l.f.id === pick)
  const stage = domNode?.closest('.uc-stage') ?? null
  let bar: { x: number; y: number } | null = null
  if (chosen && stage) {
    const s = stage.getBoundingClientRect()
    const p = flowToScreenPosition({ x: chosen.x + 40, y: chosen.y })
    bar = { x: p.x - s.left, y: p.y - s.top }
  }

  return (
    <>
      <ViewportPortal>
        {layouts.map((l) => {
          const on = l.f.id === pick
          const stop = (e: React.SyntheticEvent) => e.stopPropagation()
          return (
            <div key={l.f.id} data-obj={l.f.id} className={`seq-frag${on ? ' sel' : ''}`} style={{ left: l.x, top: l.y, width: l.w, height: l.h }}>
              {(['top', 'bottom', 'left', 'right'] as const).map((side) => (
                <i key={side} className={`seq-frag-edge ${side} nodrag nopan`} onPointerDown={() => change(l.f.id)} onDoubleClick={() => change(l.f.id, true)} />
              ))}
              <span className="seq-frag-head nodrag nopan" onPointerDown={() => change(l.f.id)} onDoubleClick={() => change(l.f.id, true)} onClick={stop}>
                <b className="seq-frag-tag">{l.f.op}</b>
                <em>{guardText(fragmentTitle(project, l.f), l.f.op)}</em>
              </span>
              {l.cuts.map((c, k) => (
                <div key={k} className="seq-frag-cut" style={{ top: yOf(c) - CUT_GAP - l.y }}>
                  <em>{guardText(l.f.operands[k + 1]?.guard ?? '')}</em>
                  {on && <b className="seq-grip cutgrip nodrag nopan" onPointerDown={(e) => grip(e, l, { cut: k })} />}
                </div>
              ))}
              {on && (
                <>
                  <b className="seq-grip top nodrag nopan" onPointerDown={(e) => grip(e, l, 'top')} />
                  <b className="seq-grip bottom nodrag nopan" onPointerDown={(e) => grip(e, l, 'bottom')} />
                </>
              )}
            </div>
          )
        })}
      </ViewportPortal>
      {stage &&
        chosen &&
        bar &&
        createPortal(
          // The portal is still a child of the canvas for React events; keep clicks on the icons from reaching it.
          <div style={{ display: 'contents' }} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
            {!open && (
              <IconBar
                x={bar.x}
                y={bar.y}
                onClose={() => change(null)}
                paint={[chosen.f.id]}
                items={[
                  { key: 'edit', label: tr('編集'), path: 'M4 20h4L19 9l-4-4L4 16z M13 7l4 4', onClick: () => change(chosen.f.id, true) },
                  ...(MULTI_OPERAND.includes(chosen.f.op) ? [{ key: 'operand', label: tr('オペランドを追加'), path: 'M4 5h16v14H4z M4 12h16 M12 15v4', onClick: () => addOperand(chosen.f), disabled: !canAdd(chosen.f) }] : []),
                  ...(chosen.f.diagram ? [{ key: 'open', label: tr('参照先の図を開く'), path: 'M14 4h6v6 M20 4l-9 9 M18 14v6H4V6h6', onClick: () => (change(null), openDiagram(chosen.f.diagram!)) }] : []),
                  { key: 'del', label: tr('削除'), path: 'M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13', onClick: () => remove(chosen.f.id) },
                ]}
              />
            )}
            {open && <FragmentPanel project={project} self={diagram.id} onOpen={(id) => (change(null), openDiagram(id))} f={chosen.f} participants={[...nodes].sort((a, b) => a.x - b.x)} canAdd={canAdd(chosen.f)} onAdd={() => addOperand(chosen.f)} update={(fn) => update(chosen.f.id, fn)} onDelete={() => remove(chosen.f.id)} onClose={() => change(chosen.f.id)} />}
          </div>,
          stage,
        )}
    </>
  )
}

function FragmentPanel({ project, self, onOpen, f, participants, canAdd, onAdd, update, onDelete, onClose }: { project: Project; self: string; onOpen: (id: string) => void; f: Fragment; participants: Participant[]; canAdd: boolean; onAdd: () => void; update: (fn: (f: Fragment) => Fragment) => void; onDelete: () => void; onClose: () => void }) {
  const name = (p: Participant) => p.name || tr('参加者')
  const edge = (key: 'from' | 'to', label: string) => (
    <label className="f">
      {label}
      <select value={f[key] ?? ''} onChange={(e) => update((x) => ({ ...x, [key]: e.target.value || undefined }))}>
        <option value="">{tr('自動(中のメッセージに合わせる)')}</option>
        {participants.map((p) => (
          <option key={p.id} value={p.id}>
            {name(p)}
          </option>
        ))}
      </select>
    </label>
  )
  return (
    <Bubble onClose={onClose}>
      <Header title={tr('コンバインドフラグメント')} onClose={onClose} />
      <div className="panel-body">
        <div className="seg" role="group" aria-label={tr('種類')}>
          {FRAGMENT_OPS.map((op) => (
            <button
              key={op}
              className={`btn${f.op === op ? ' on' : ''}`}
              aria-pressed={f.op === op}
              onClick={() => update(({ diagram: linked, ...x }) => ({ ...x, op, operands: MULTI_OPERAND.includes(op) ? x.operands : x.operands.slice(0, 1), ...(op === 'ref' && linked ? { diagram: linked } : {}) }))}
            >
              {op}
            </button>
          ))}
        </div>
        <div className="dim">{OP_HINT(f.op)}</div>
        {f.op === 'ref' && (
          <DiagramLinkField
            project={project}
            label={tr('参照するシーケンス図')}
            types={['sequence']}
            except={self}
            value={f.diagram}
            onOpen={onOpen}
            onChange={(id) =>
              // The name is also kept as text, so the frame still says what it stood for if that diagram is deleted.
              update(({ diagram: _, ...x }) => (id ? { ...x, diagram: id, operands: x.operands.map((o, k) => (k === 0 ? { ...o, guard: project.diagrams.find((d) => d.id === id)?.name ?? o.guard } : o)) } : x))
            }
          />
        )}
        {!f.diagram && f.operands.map((o, i) => (
          <div key={i} className="row">
            <label className="f" style={{ flex: 1 }}>
              {f.operands.length > 1 ? tr('{name} {n}', { name: GUARD_NAME(f.op), n: i + 1 }) : GUARD_NAME(f.op)}
              <input
                type="text"
                value={o.guard}
                autoFocus={i === 0}
                placeholder={tr('例: 在庫あり')}
                onChange={(e) => update((x) => ({ ...x, operands: x.operands.map((p, k) => (k === i ? { ...p, guard: e.target.value } : p)) }))}
              />
            </label>
            {i > 0 && (
              <button className="btn" onClick={() => update((x) => ({ ...x, operands: x.operands.filter((_, k) => k !== i) }))} aria-label={tr('削除')}>
                ×
              </button>
            )}
          </div>
        ))}
        {MULTI_OPERAND.includes(f.op) && (
          <button className="btn" onClick={onAdd} disabled={!canAdd}>
            {tr('オペランドを追加')}
          </button>
        )}
        {edge('from', tr('左端の参加者'))}
        {edge('to', tr('右端の参加者'))}
        <button className="btn danger" onClick={onDelete}>
          {tr('削除')}
        </button>
      </div>
    </Bubble>
  )
}
