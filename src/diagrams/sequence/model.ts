import type { BarSpan, Fragment, FragmentOp, MessageKind, Participant, ParticipantKind, Project, SequenceDiagram, SequenceMessage } from '../../types'
import { tr } from '../../i18n'
import { uid } from '../../util'
import { normalizeNotes } from '../../board/noteData'

// The sequence diagram's data: participants (lifelines, left to right by `x`) and the messages between them (top to bottom by list order).

export const newSequenceDiagram = (name: string): SequenceDiagram => ({ id: uid(), type: 'sequence', name, participants: [], messages: [], barSpans: [], fragments: [], notes: [] })

export const KIND_NAME = (k: ParticipantKind) => ({ participant: tr('参加者'), actor: tr('アクター') })[k]
export const MESSAGE_NAME = (k: MessageKind) => ({ sync: tr('同期'), async: tr('非同期'), return: tr('戻り'), create: tr('生成'), destroy: tr('破棄'), found: tr('見つからない'), lost: tr('失われた') })[k]
export const MESSAGE_KINDS: MessageKind[] = ['sync', 'async', 'return', 'create', 'destroy', 'found', 'lost']
// A message that is not between two lifelines: one end is a dot in the open.
export const isOpenEnded = (k: MessageKind) => k === 'found' || k === 'lost'

// Participants stand in one row: only their `x` counts, `y` is always 0.
export const newParticipant = (n: number, kind: ParticipantKind, x: number): Participant => ({ id: uid(), detail: '', kind, name: kind === 'actor' ? tr('アクター{n}', { n }) : tr('参加者{n}', { n }), x, y: 0 })

export const newMessage = (from: string, to: string, kind: MessageKind = 'sync'): SequenceMessage => ({ id: uid(), detail: '', from, to, kind, label: '' })

// Left to right.
export const byX = (ps: Participant[]) => [...ps].sort((a, b) => a.x - b.x)

const KINDS: ParticipantKind[] = ['participant', 'actor']
const MESSAGES = MESSAGE_KINDS

// Fills in what a stored sequence diagram lacks (older or hand-written files).
export const normalizeSequenceDiagram = (raw: Record<string, any>, base: { id: string; name: string }): SequenceDiagram => ({
  ...base,
  type: 'sequence',
  participants: (raw.participants ?? []).map(
    (p: Partial<Participant>, i: number): Participant => ({ id: p.id ?? uid(), detail: p.detail ?? '', kind: KINDS.includes(p.kind as ParticipantKind) ? (p.kind as ParticipantKind) : 'participant', name: p.name ?? '', x: p.x ?? i * 220, y: 0 }),
  ),
  messages: (raw.messages ?? []).map(
    (m: Partial<SequenceMessage>): SequenceMessage => ({ id: m.id ?? uid(), detail: m.detail ?? '', from: m.from ?? '', to: m.to ?? '', kind: MESSAGES.includes(m.kind as MessageKind) ? (m.kind as MessageKind) : 'sync', label: m.label ?? '' }),
  ),
  barSpans: (Array.isArray(raw.barSpans) ? raw.barSpans : []).flatMap((s: Partial<BarSpan>) => (typeof s?.key === 'string' && typeof s.start === 'string' && typeof s.end === 'string' ? [{ key: s.key, start: s.start, end: s.end, ...(typeof s.startFrac === 'number' ? { startFrac: s.startFrac } : {}), ...(typeof s.endFrac === 'number' ? { endFrac: s.endFrac } : {}) }] : [])),
  fragments: (Array.isArray(raw.fragments) ? raw.fragments : []).flatMap((f: Partial<Fragment>): Fragment[] => {
    if (!f || typeof f.start !== 'string' || typeof f.end !== 'string' || !FRAGMENT_OPS.includes(f.op as FragmentOp)) return []
    const operands = (Array.isArray(f.operands) ? f.operands : []).map((o, i) => ({ guard: typeof o?.guard === 'string' ? o.guard : '', ...(i > 0 && typeof o?.start === 'string' ? { start: o.start } : {}) }))
    return [{ id: typeof f.id === 'string' ? f.id : uid(), op: f.op as FragmentOp, start: f.start, end: f.end, operands: operands.length ? operands : [{ guard: '' }], ...(typeof f.from === 'string' ? { from: f.from } : {}), ...(typeof f.to === 'string' ? { to: f.to } : {}), ...(f.op === 'ref' && typeof f.diagram === 'string' ? { diagram: f.diagram } : {}) }]
  }),
  notes: normalizeNotes(raw.notes),
})

// An activation bar: a stretch of a lifeline where the participant is busy with a call it received (as in StarUML: the sender needs none).
export interface Bar {
  // The message that opens it + its participant: stays the same when the length is changed.
  key: string
  participant: string
  // Places in the message list (in steps; fractions between two messages): it opens at the call and closes at the return, or runs on while the participant keeps sending.
  start: number
  end: number
  // 0 for the first; a bar that begins inside another one of the same participant is a sub-process, one level to the right.
  level: number
  // Who called (the participant itself for a message to itself).
  caller: string
  closed: boolean
}

export function activations(messages: SequenceMessage[], spans: BarSpan[] = []): Bar[] {
  const bars: Bar[] = []
  const open = new Map<string, Bar[]>()
  const add = (participant: string, i: number, caller: string, stack: Bar[]) => {
    const bar: Bar = { key: `${messages[i].id}:${participant}`, participant, start: i, end: i, level: 0, caller, closed: false }
    stack.push(bar)
    open.set(participant, stack)
    bars.push(bar)
  }
  messages.forEach((m, i) => {
    // A creation or destruction opens no bar, nor does a message lost in the open.
    if (m.kind === 'create' || m.kind === 'destroy' || m.kind === 'lost') return
    const stack = open.get(m.from) ?? []
    if (m.kind === 'return') {
      let at = -1
      for (let k = stack.length - 1; k >= 0 && at < 0; k--) if (stack[k].caller === m.to) at = k
      if (at < 0) at = stack.length - 1
      if (at >= 0) {
        const [bar] = stack.splice(at, 1)
        bar.end = i
        bar.closed = true
      }
      return
    }
    add(m.to, i, m.kind === 'found' ? '' : m.from, open.get(m.to) ?? [])
  })
  // Without a return, a bar lasts while the participant goes on sending; an outer one covers the sub-processes inside it.
  for (const b of [...bars].reverse()) {
    // A message to itself holds only its own loop: what the participant sends next starts from the lifeline, not from this bar.
    if (b.closed || b.caller === b.participant) continue
    let k = b.start + 1
    while (k < messages.length && messages[k].from === b.participant) k++
    b.end = Math.max(b.end, k - 1)
    for (const o of bars) if (o !== b && o.participant === b.participant && o.start > b.start && o.start <= b.end) b.end = Math.max(b.end, o.end)
  }
  // Lengths set by hand win over the computed ones.
  const at = new Map(messages.map((m, i) => [m.id, i]))
  for (const s of spans) {
    const b = bars.find((x) => x.key === s.key)
    const i = at.get(s.start)
    const j = at.get(s.end)
    // Places are in message steps and need not be whole: a bar may end between two messages.
    if (b && i !== undefined && j !== undefined && i + (s.startFrac ?? 0) <= j + (s.endFrac ?? 0)) {
      b.start = i + (s.startFrac ?? 0)
      b.end = j + (s.endFrac ?? 0)
    }
  }
  // A bar that begins inside an earlier one of its participant sits one level to the right, so a bar stretched over another
  // makes that one a sub-process, and bars that merely follow each other stay on the line.
  const order = new Map(bars.map((b, i) => [b, i]))
  const before = (o: Bar, b: Bar) => o.start < b.start || (o.start === b.start && (o.end > b.end || (o.end === b.end && order.get(o)! < order.get(b)!)))
  for (const b of bars) b.level = bars.filter((o) => o !== b && o.participant === b.participant && before(o, b) && o.end >= b.start).length
  return bars
}

// The bar a message at place `i` touches on a participant: the rightmost one that is open there.
export const barAt = (bars: Bar[], participant: string, i: number): Bar | undefined =>
  bars.filter((b) => b.participant === participant && b.start <= i && i <= b.end).sort((a, b) => b.level - a.level)[0]

// ---- combined fragments ----

export const FRAGMENT_OPS: FragmentOp[] = ['alt', 'opt', 'loop', 'par', 'break', 'critical', 'ref']
// Kinds that can have several operands (separated by dashed lines): alternatives and parallel threads.
export const MULTI_OPERAND: FragmentOp[] = ['alt', 'par']
export const OP_HINT = (op: FragmentOp) => ({ alt: tr('どれか1つ(条件分岐)'), opt: tr('条件が合うときだけ'), loop: tr('くり返し'), par: tr('並行して実行'), break: tr('中断して抜ける'), critical: tr('排他(途中で割り込まれない)'), ref: tr('別の図(やり取り)を参照する') })[op]
export const GUARD_NAME = (op: FragmentOp) => (op === 'loop' ? tr('くり返しの条件') : op === 'ref' ? tr('参照する図の名前') : tr('条件'))

// Where a fragment sits in the message list; null when a message of it is gone.
export function fragmentSpan(f: Fragment, messages: SequenceMessage[]): { start: number; end: number; cuts: number[] } | null {
  const at = new Map(messages.map((m, i) => [m.id, i]))
  const a = at.get(f.start)
  const b = at.get(f.end)
  if (a === undefined || b === undefined) return null
  const start = Math.min(a, b)
  const end = Math.max(a, b)
  const cuts = f.operands.slice(1).flatMap((o) => {
    const i = o.start === undefined ? undefined : at.get(o.start)
    return i !== undefined && i > start && i <= end ? [i] : []
  })
  return { start, end, cuts }
}

// A fragment around the given messages (from the first to the last of them in the list).
export function wrapMessages(d: SequenceDiagram, ids: string[], op: FragmentOp): { diagram: SequenceDiagram; id: string } {
  const at = d.messages.flatMap((m, i) => (ids.includes(m.id) ? [i] : []))
  const frag: Fragment = { id: uid(), op, start: d.messages[Math.min(...at)].id, end: d.messages[Math.max(...at)].id, operands: [{ guard: '' }] }
  return { diagram: { ...d, fragments: [...d.fragments, frag] }, id: frag.id }
}

// After messages were removed: a fragment whose first / last message is gone shrinks to the nearest one left inside it, and goes when none is left.
export function fixFragments(before: SequenceMessage[], after: SequenceMessage[], fragments: Fragment[]): Fragment[] {
  if (after.length >= before.length && after.every((m, i) => m === before[i] || m.id === before[i]?.id)) return fragments
  const alive = new Set(after.map((m) => m.id))
  const place = new Map(before.map((m, i) => [m.id, i]))
  const survivors = (from: number, to: number) => before.slice(from, to + 1).filter((m) => alive.has(m.id))
  return fragments.flatMap((f) => {
    const s = place.get(f.start)
    const e = place.get(f.end)
    if (s === undefined || e === undefined) return alive.has(f.start) && alive.has(f.end) ? [f] : []
    const inside = survivors(s, e)
    if (!inside.length) return []
    const operands = f.operands.filter((o, i) => i === 0 || (o.start !== undefined && alive.has(o.start)))
    return [{ ...f, start: inside[0].id, end: inside[inside.length - 1].id, operands }]
  })
}

// Room the fragments need on the lifelines: extra height above the first message of a frame (for its tag), at each dashed line and
// below the last message. rowShifts[i] is the total added before message i (the last one is for the end of the lifelines).
export const PAD_OPEN = 30
// A dashed line between operands takes a row of its own (one message step and a little more for its condition) instead of lying on the messages.
export const PAD_CUT = 40
export const PAD_CLOSE = 16
export function rowShifts(messages: SequenceMessage[], fragments: Fragment[]): number[] {
  const add = new Array(messages.length + 1).fill(0)
  for (const f of fragments) {
    const s = fragmentSpan(f, messages)
    if (!s) continue
    add[s.start] += PAD_OPEN
    s.cuts.forEach((c) => (add[c] += PAD_CUT))
    add[s.end + 1] += PAD_CLOSE
  }
  let sum = 0
  return add.map((a) => (sum += a))
}

// Where a lifeline begins (the first message that creates it: its box comes down to that height) and where it ends (the first that destroys it).
export function lifespan(messages: SequenceMessage[], id: string): { born?: number; died?: number } {
  const born = messages.findIndex((m) => m.kind === 'create' && m.to === id)
  const died = messages.findIndex((m) => m.kind === 'destroy' && m.to === id)
  return { ...(born >= 0 ? { born } : {}), ...(died >= 0 ? { died } : {}) }
}

// What a fragment shows at its head: a reference shows the name of the diagram it points to (as it is now), or the text when it points to none.
export const fragmentTitle = (p: Pick<Project, 'diagrams'>, f: Fragment) => (f.diagram && p.diagrams.find((d) => d.id === f.diagram)?.name) || (f.operands[0]?.guard ?? '')
