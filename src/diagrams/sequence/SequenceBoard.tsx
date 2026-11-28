import type { BarSpan, FragmentOp } from '../../types'
import { graphBoard, type GraphGrow, type GraphSpec } from '../../board/GraphBoard'
import { tr } from '../../i18n'
import type { Participant, ParticipantKind, SequenceDiagram, SequenceMessage } from '../../types'
import { rowY, seqEdgeTypes, seqNodeTypes, slotAt } from './flow'
import { activations, fixFragments, isOpenEnded, KIND_NAME, lifespan, MESSAGE_KINDS, MESSAGE_NAME, newMessage, newParticipant, rowShifts, wrapMessages } from './model'
import { FRAGMENT_CHOICES, FragmentLayer } from './fragments'
import { MessagePanel, ParticipantPanel } from './Panels'

// The sequence diagram's board: what is particular to it, handed to the shared graph board.
// Participants stand in one row (their y is fixed); the messages are the board's arrows, drawn in list order from top to bottom.

const ICON: Record<ParticipantKind, string> = {
  participant: 'M4 6h16v8H4z M12 14v6',
  actor: 'M12 3a2.5 2.5 0 100 5 2.5 2.5 0 000-5z M12 8v7 M6 11h12 M12 15l-4 6 M12 15l4 6',
}

// Message kinds: a filled head (sync), an open one (async), a dashed line back (return).
const KIND_ICON = {
  sync: 'M3 12h12 M14 7l6 5-6 5z',
  async: 'M3 12h16 M14 7l5 5-5 5',
  return: 'M21 12h-2 M16 12h-3 M10 12h-2 M5 12l5-5 M5 12l5 5',
  create: 'M3 12h3 M9 12h3 M15 12h2 M14 7l5 5-5 5 M19 5v14',
  destroy: 'M3 12h10 M15 8l6 8 M21 8l-6 8',
  found: 'M4 12m-2 0a2 2 0 104 0a2 2 0 10-4 0 M6 12h10 M15 7l5 5-5 5z',
  lost: 'M3 12h10 M12 7l-1 0 M18 12m-2.5 0a2.5 2.5 0 105 0a2.5 2.5 0 10-5 0',
}

// A new participant goes right of the selected one, with a message to it.
const GROWS: GraphGrow<Participant>[] = [{ key: 'call', label: tr('呼び出し先の参加者'), icon: ICON.participant, kind: 'participant', place: (s) => ({ x: s.x + 220, y: 0 }), step: { x: 220, y: 0 }, arrow: 'out' }]

// The rows of the fragments' room, worked out once for each version of the messages / fragments.
let shiftMemo: { m: unknown; f: unknown; v: number[] } | null = null
const shiftsOf = (d: SequenceDiagram) => {
  if (!shiftMemo || shiftMemo.m !== d.messages || shiftMemo.f !== d.fragments) shiftMemo = { m: d.messages, f: d.fragments, v: rowShifts(d.messages, d.fragments) }
  return shiftMemo.v
}

const spec: GraphSpec<Participant, SequenceMessage> = {
  nodesKey: 'participants',
  edgesKey: 'messages',
  nodeType: 'seqp',
  edgeType: 'seqmsg',
  noteEdgeType: 'seqnotelink',
  nodeTypes: seqNodeTypes,
  edgeTypes: seqEdgeTypes,
  rfNode: (p, o) => {
    const spans = (o.diagram as SequenceDiagram).barSpans
    const shift = shiftsOf(o.diagram as SequenceDiagram)
    const setSpans = (fn: (list: BarSpan[]) => BarSpan[]) => o.edit((d: SequenceDiagram) => ({ ...d, barSpans: fn(d.barSpans) }))
    // A participant created by a message has its box at that height, the others in the top row.
    const span = lifespan(o.edges, p.id)
    const heads = o.nodes.filter((n) => lifespan(o.edges, n.id).born === undefined).map((n) => o.dims[n.id]?.height ?? 44)
    const top = heads.length ? Math.min(...heads) : 44
    const h = o.measured?.height ?? 44
    const drop = span.born === undefined ? 0 : rowY(span.born, shift) + h / 2
    return {
      id: p.id,
      type: 'seqp',
      position: { x: p.x, y: span.born === undefined ? 0 : top + rowY(span.born, shift) - h / 2 },
      data: {
        participant: p,
        messages: o.edges.length,
        shift,
        drop,
        ...(span.died !== undefined ? { died: span.died } : {}),
        bars: activations(o.edges, spans).filter((x) => x.participant === p.id),
        crossings: o.edges.flatMap((m, index) => {
          const a = o.nodes.find((n) => n.id === m.from)
          const c = o.nodes.find((n) => n.id === m.to)
          return !isOpenEnded(m.kind) && m.from !== p.id && m.to !== p.id && a && c && Math.min(a.x, c.x) < p.x && p.x < Math.max(a.x, c.x) ? [{ index, kind: m.kind }] : []
        }),
        // A length set by hand is kept as message ids, so it follows the messages when they are moved.
        setSpan: (key: string, start: number, end: number) => {
          const at = (v: number) => {
            const i = Math.max(0, Math.min(o.edges.length - 1, Math.round(v)))
            return { id: o.edges[i].id, frac: Math.round((v - i) * 100) / 100 }
          }
          const s = at(start)
          const e = at(end)
          setSpans((l) => [...l.filter((x) => x.key !== key), { key, start: s.id, end: e.id, ...(s.frac ? { startFrac: s.frac } : {}), ...(e.frac ? { endFrac: e.frac } : {}) }])
        },
        resetSpan: (key: string) => setSpans((l) => l.filter((s) => s.key !== key)),
        hasSpan: (key: string) => spans.some((s) => s.key === key),
        // A message to itself, right after the call that opened the bar: it sits inside the bar as a sub-process.
        addSelf: (place: number) =>
          o.edit((d: SequenceDiagram) => {
            const list = [...d.messages]
            list.splice(Math.min(list.length, Math.floor(place) + 1), 0, newMessage(p.id, p.id))
            return { ...d, messages: list }
          }),
      },
      selected: o.selected,
      measured: o.measured,
    }
  },
  rfEdge: (m, _a, _b, selected, index, d) => ({ id: m.id, source: m.from, target: m.to, type: 'seqmsg', data: { message: m, index, shift: shiftsOf(d as SequenceDiagram) }, selected }),
  selfLoops: true,
  slotAt,
  size: { width: 120, height: 44 },
  makeNode: (kind, existing, x) => newParticipant(existing.length + 1, kind as ParticipantKind, x),
  makeEdge: (from, to) => newMessage(from, to),
  canConnect: () => true,
  swap: (m) => ({ from: m.to, to: m.from }),
  Overlay: FragmentLayer,
  groupWrap: { label: tr('フラグメントで囲む'), icon: 'M4 5h16v14H4z M4 9h6', choices: FRAGMENT_CHOICES, apply: (d: SequenceDiagram, ids: string[], op: string) => wrapMessages(d, ids, op as FragmentOp).diagram },
  // The participants stay in one row (the box of a created one only seems lower): their `y` is always 0.
  afterData: (before: SequenceDiagram, after: SequenceDiagram) => {
    const d = after.participants.some((p) => p.y !== 0) ? { ...after, participants: after.participants.map((p) => (p.y === 0 ? p : { ...p, y: 0 })) } : after
    return before.messages === d.messages ? d : { ...d, fragments: fixFragments(before.messages, d.messages, d.fragments) }
  },
  edgeKinds: MESSAGE_KINDS.map((k) => ({ key: k, label: MESSAGE_NAME(k), icon: KIND_ICON[k], patch: { kind: k } })),
  paneKinds: (['participant', 'actor'] as const).map((k) => ({ kind: k, label: KIND_NAME(k), icon: ICON[k] })),
  grows: () => GROWS,
  editable: () => true,
  name: (p) => p.name || KIND_NAME(p.kind),
  hint: tr('空いている所をダブルクリックすると、参加者を追加するアイコンが出ます'),
  NodePanel: ParticipantPanel,
  EdgePanel: MessagePanel,
}

export const SequenceBoard = graphBoard<SequenceDiagram, Participant, SequenceMessage>(spec)
