import { pruneNotes } from '../board/noteData'
import { newActivityNode, newFlow } from '../diagrams/activity/model'
import { layers, layoutActivity, place } from '../diagrams/layers'
export { layers }
import { FRAGMENT_OPS, newMessage, newParticipant } from '../diagrams/sequence/model'
import { newStateNode, newTransition } from '../diagrams/state/model'
import { newActor, newUseCase } from '../diagrams/usecase/model'
import type {
  Actor,
  ActivityDiagram,
  ActivityFlow,
  ActivityKind,
  ActivityLane,
  ActivityNode,
  Fragment,
  FragmentOp,
  MessageKind,
  Participant,
  Project,
  SequenceDiagram,
  SequenceMessage,
  StateDiagram,
  StateKind,
  StateNode,
  StateTransition,
  UcDiagram,
  UcLink,
  UcLinkType,
  UseCase,
} from '../types'
import { uid } from '../util'

// Writing the UML behaviour diagrams: sequence, use case, activity and state. The AI names things; ids and places are made here.
// Sequence, activity and state diagrams are written whole (what the call describes becomes the diagram; what already matches keeps its id and memo); use cases are added to and changed by name.
export interface UmlResult {
  project: Project
  output: string
  isError?: boolean
}
type Input = Record<string, any>

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const list = <T = any>(v: unknown): T[] => (Array.isArray(v) ? v : [])
const low = (s: string) => s.trim().toLowerCase()
const text = (v: unknown) =>
  Array.isArray(v)
    ? v
        .map((x) => String(x).trim())
        .filter(Boolean)
        .join('\n')
    : str(v)
const bad = (project: Project, message: string): UmlResult => ({ project, output: message, isError: true })
const done = (project: Project, o: object): UmlResult => ({ project, output: JSON.stringify({ ok: true, ...o }) })
const withDiagram = <D extends { id: string }>(p: Project, d: D): Project => ({ ...p, diagrams: p.diagrams.map((x) => (x.id === d.id ? (d as never) : x)) })
const find = (p: Project, ref: unknown, type: string) => {
  const key = str(ref)
  return p.diagrams.find((d) => d.type === type && (d.id === key || d.name === key || low(d.name) === low(key)))
}

// ---------- sequence ----------

const MESSAGE_OK: MessageKind[] = ['sync', 'async', 'return', 'create', 'destroy']

export function sequenceApply(p: Project, input: Input): UmlResult {
  const d = find(p, input.diagram, 'sequence') as SequenceDiagram | undefined
  if (!d) return bad(p, 'no sequence diagram with this id or name (use list_diagrams, or create_diagram with type "sequence")')
  const named = list<string | Input>(input.participants).map((x) => (typeof x === 'string' ? { name: x } : x))
  if (!named.length) return bad(p, 'give the participants (in the order of the lifelines, left to right)')
  const participants: Participant[] = named.map((x, i) => {
    const name = str(x.name)
    const old = d.participants.find((o) => low(o.name) === low(name))
    const kind = x.kind === 'actor' ? 'actor' : x.kind === 'participant' ? 'participant' : (old?.kind ?? 'participant')
    return { ...(old ?? newParticipant(i + 1, kind, 0)), name, kind, x: i * 220, y: 0 }
  })
  if (new Set(participants.map((x) => low(x.name))).size !== participants.length || participants.some((x) => !x.name)) return bad(p, 'participant names must be given and different')
  const byName = (n: unknown) => participants.find((x) => low(x.name) === low(str(n)))
  const messages: SequenceMessage[] = []
  for (const [i, m] of list<Input>(input.messages).entries()) {
    const from = byName(m.from)
    const to = byName(m.to)
    if (!from || !to) return bad(p, `message ${i + 1}: "${str(m.from)}" → "${str(m.to)}" is not one of the participants (${participants.map((x) => x.name).join(', ')})`)
    const kind = (m.kind === undefined ? 'sync' : m.kind) as MessageKind
    if (!MESSAGE_OK.includes(kind)) return bad(p, `message ${i + 1}: kind is one of ${MESSAGE_OK.join(', ')}`)
    const was = d.messages.find((o, j) => !messages.some((x) => x.id === o.id) && o.from === from.id && o.to === to.id && o.kind === kind && (j === i || o.label === str(m.label)))
    messages.push({ ...(was ?? newMessage(from.id, to.id, kind)), from: from.id, to: to.id, kind, label: str(m.label) })
  }
  const fragments: Fragment[] = []
  for (const [i, f] of list<Input>(input.fragments).entries()) {
    const op = f.op as FragmentOp
    if (!FRAGMENT_OPS.includes(op) || op === 'ref') return bad(p, `fragment ${i + 1}: op is one of alt, opt, loop, par, break, critical`)
    const a = Number(f.from_message)
    const b = Number(f.to_message)
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b > messages.length || a > b)
      return bad(p, `fragment ${i + 1}: from_message / to_message are message numbers (1 to ${messages.length}), from <= to`)
    const guards = list<string>(f.guards).map(str)
    const starts = list<number>(f.operand_starts).map(Number)
    if (starts.some((s) => !Number.isInteger(s) || s <= a || s > b))
      return bad(p, `fragment ${i + 1}: operand_starts are the message numbers where the 2nd, 3rd... operand begins (after from_message, up to to_message)`)
    const operands = [{ guard: guards[0] ?? '' }, ...starts.map((s, k) => ({ guard: guards[k + 1] ?? '', start: messages[s - 1].id }))]
    const old = d.fragments.find((o) => o.op === op && o.start === messages[a - 1].id && o.end === messages[b - 1].id)
    fragments.push({ ...(old ?? { id: uid() }), id: old?.id ?? uid(), op, start: messages[a - 1].id, end: messages[b - 1].id, operands })
  }
  const next: SequenceDiagram = { ...d, participants, messages, fragments, barSpans: [] }
  return done(withDiagram(p, next), { participants: participants.length, messages: messages.length, fragments: fragments.length })
}

// ---------- use case ----------

const UC_TYPES: UcLinkType[] = ['association', 'include', 'extend', 'generalization']

export function usecaseApply(p: Project, input: Input): UmlResult {
  const d = find(p, input.diagram, 'usecase') as UcDiagram | undefined
  if (!d) return bad(p, 'no use case diagram with this id or name (use list_diagrams, or create_diagram with type "usecase")')
  let actors = [...p.actors]
  let useCases = [...p.useCases]
  const mine = new Set<string>()
  const actorByName = (n: unknown) => actors.find((a) => low(a.name) === low(str(n)))
  const ucByName = (n: unknown) => useCases.find((u) => low(u.name) === low(str(n)))
  for (const a of list<Input>(input.actors)) {
    const name = str(a.name)
    if (!name) return bad(p, 'every actor needs a name')
    const old = actorByName(name)
    const next: Actor = {
      ...(old ?? newActor(actors.length + 1)),
      name,
      ...(a.kind === 'system' || a.kind === 'person' ? { kind: a.kind } : {}),
      ...(a.note !== undefined ? { detail: str(a.note) } : {}),
    }
    actors = old ? actors.map((x) => (x.id === old.id ? next : x)) : [...actors, next]
    mine.add(next.id)
  }
  const ucs: { uc: UseCase; primary?: Actor; secondary: Actor[] }[] = []
  for (const u of list<Input>(input.use_cases)) {
    const name = str(u.name)
    if (!name) return bad(p, 'every use case needs a name')
    const old = ucByName(name)
    const primary = u.primary_actor === undefined ? undefined : actorByName(u.primary_actor)
    if (u.primary_actor !== undefined && str(u.primary_actor) && !primary) return bad(p, `use case ${name}: the actor "${str(u.primary_actor)}" is not defined (add it to actors)`)
    const secondary = list<string>(u.secondary_actors).map((n) => actorByName(n))
    if (secondary.some((x) => !x)) return bad(p, `use case ${name}: a secondary actor is not defined (add it to actors)`)
    const next: UseCase = {
      ...(old ?? { ...newUseCase(useCases), name }),
      name,
      ...(u.summary !== undefined ? { summary: str(u.summary) } : {}),
      ...(u.preconditions !== undefined ? { preconditions: text(u.preconditions) } : {}),
      ...(u.postconditions !== undefined ? { postconditions: text(u.postconditions) } : {}),
      ...(u.basic_flow !== undefined ? { basicFlow: text(u.basic_flow) } : {}),
      ...(u.alternative_flows !== undefined ? { alternativeFlows: text(u.alternative_flows) } : {}),
      ...(u.exception_flows !== undefined ? { exceptionFlows: text(u.exception_flows) } : {}),
      ...(u.primary_actor !== undefined ? { primaryActorId: primary?.id ?? null } : {}),
      ...(u.secondary_actors !== undefined ? { secondaryActorIds: (secondary as Actor[]).map((x) => x.id) } : {}),
    }
    useCases = old ? useCases.map((x) => (x.id === old.id ? next : x)) : [...useCases, next]
    mine.add(next.id)
    ucs.push({ uc: next, primary: next.primaryActorId ? actors.find((a) => a.id === next.primaryActorId) : undefined, secondary: (secondary as Actor[]).filter(Boolean) })
  }
  // Removing: gone from the project, with their places and lines in every use case diagram.
  const gone = new Set<string>()
  for (const n of list<string>(input.remove_actors)) actorByName(n) && gone.add(actorByName(n)!.id)
  for (const n of list<string>(input.remove_use_cases)) ucByName(n) && gone.add(ucByName(n)!.id)
  let diagrams = p.diagrams
  if (gone.size) {
    actors = actors.filter((a) => !gone.has(a.id))
    useCases = useCases
      .filter((u) => !gone.has(u.id))
      .map((u) => ({
        ...u,
        primaryActorId: u.primaryActorId && gone.has(u.primaryActorId) ? null : u.primaryActorId,
        secondaryActorIds: u.secondaryActorIds.filter((x) => !gone.has(x)),
        relatedIds: u.relatedIds.filter((x) => !gone.has(x)),
      }))
    diagrams = diagrams.map((x) => {
      if (x.type !== 'usecase') return x
      // An actor's extra placements have node ids of their own.
      const goneNodes = new Set([...gone, ...x.ucPlacements.filter((q) => gone.has(q.refId)).map((q) => q.id ?? q.refId)])
      return {
        ...x,
        ucPlacements: x.ucPlacements.filter((q) => !gone.has(q.refId)),
        ucLinks: x.ucLinks.filter((l) => !goneNodes.has(l.from) && !goneNodes.has(l.to)),
        notes: pruneNotes(x.notes, new Set([...goneNodes, ...x.ucLinks.filter((l) => goneNodes.has(l.from) || goneNodes.has(l.to)).map((l) => l.id)])),
      }
    })
  }
  let cur = (diagrams.find((x) => x.id === d.id) as UcDiagram) ?? d
  const isUc = (id: string) => useCases.some((u) => u.id === id)
  const isActor = (id: string) => actors.some((a) => a.id === id)
  const refOf = (n: unknown, prefer: 'actor' | 'usecase') => {
    const a = actorByName(n)
    const u = ucByName(n)
    return prefer === 'actor' ? (a ?? u) : (u ?? a)
  }
  const links: UcLink[] = [...cur.ucLinks]
  const addLink = (from: string, to: string, type: UcLinkType) => {
    const same = links.some(
      (l) => (l.from === from && l.to === to && l.type === type) || (type === 'association' && ((l.from === from && l.to === to) || (l.from === to && l.to === from)) && l.type === 'association'),
    )
    if (!same) links.push({ id: uid(), detail: '', from, to, type })
  }
  for (const l of list<Input>(input.links)) {
    const type = UC_TYPES.includes(l.type) ? (l.type as UcLinkType) : 'association'
    const a = refOf(l.from, type === 'association' ? 'actor' : 'usecase')
    const b = refOf(l.to, 'usecase')
    if (!a || !b) return bad(p, `link ${str(l.from)} → ${str(l.to)}: both ends must be actors or use cases that exist`)
    const ok = (isActor(a.id) && isUc(b.id) && type === 'association') || (isUc(a.id) && isUc(b.id) && type !== 'association') || (isActor(a.id) && isActor(b.id) && type === 'generalization')
    if (!ok) return bad(p, `link ${str(l.from)} → ${str(l.to)}: ${type} joins ${type === 'association' ? 'an actor and a use case' : 'two use cases (generalization also two actors)'}`)
    mine.add(a.id)
    mine.add(b.id)
    addLink(a.id, b.id, type)
  }
  // The actors of a use case are linked to it.
  for (const { uc, primary, secondary } of ucs) for (const a of [...(primary ? [primary] : []), ...secondary]) addLink(a.id, uc.id, 'association')
  // Everything this call touched is on the diagram; the diagram is laid out again.
  // Extra placements of an actor (own node id) stay as the user drew them, with their lines.
  const copies = cur.ucPlacements.filter((q) => q.id && isActor(q.refId))
  const placed = new Map(cur.ucPlacements.filter((q) => !q.id).map((q) => [q.refId, q]))
  const wanted = [...new Set([...placed.keys(), ...mine])].filter((id) => isActor(id) || isUc(id))
  const ucIds = wanted.filter(isUc)
  const left = wanted.filter((id) => isActor(id) && actors.find((a) => a.id === id)!.kind !== 'system')
  const right = wanted.filter((id) => isActor(id) && actors.find((a) => a.id === id)!.kind === 'system')
  const ROWS = 4
  const cols = Math.max(1, Math.ceil(ucIds.length / ROWS))
  const rows = Math.min(ROWS, Math.max(ucIds.length, 1))
  const X0 = 300
  const frameH = rows * 110 + 60
  const ucPlacements = [
    ...copies,
    ...ucIds.map((id, i) => ({ kind: 'usecase' as const, refId: id, x: X0 + Math.floor(i / ROWS) * 260, y: 70 + (i % ROWS) * 110 })),
    ...left.map((id, i) => ({ kind: 'actor' as const, refId: id, x: 40, y: 40 + (i + 0.5) * (frameH / left.length) - 50 })),
    ...right.map((id, i) => ({ kind: 'actor' as const, refId: id, x: X0 + cols * 260 + 60, y: 40 + (i + 0.5) * (frameH / right.length) - 50 })),
  ]
  const wantBoundary = input.boundary !== undefined ? str(input.boundary) : undefined
  let boundaries = cur.boundaries
  if (wantBoundary !== undefined || boundaries.length) {
    const first = boundaries[0]
    const name = wantBoundary ?? first?.name ?? ''
    boundaries = ucIds.length && (wantBoundary || first) ? [{ ...(first ?? { id: uid(), detail: '' }), name, x: X0 - 40, y: 20, w: cols * 260 + 20, h: frameH }, ...boundaries.slice(1)] : boundaries
  }
  cur = { ...cur, ucPlacements, ucLinks: links.filter((l) => (wanted.includes(l.from) || copies.some((c) => c.id === l.from)) && (wanted.includes(l.to) || copies.some((c) => c.id === l.to))), boundaries }
  const project: Project = { ...p, actors, useCases, diagrams: diagrams.map((x) => (x.id === d.id ? cur : x)) }
  return done(project, { actors_in_diagram: left.length + right.length, use_cases_in_diagram: ucIds.length, links: cur.ucLinks.length })
}

// ---------- activity ----------

const ACT_KINDS: ActivityKind[] = ['start', 'end', 'action', 'decision', 'bar', 'object']

export function activityApply(p: Project, input: Input): UmlResult {
  const d = find(p, input.diagram, 'activity') as ActivityDiagram | undefined
  if (!d) return bad(p, 'no activity diagram with this id or name (use list_diagrams, or create_diagram with type "activity")')
  const given = list<Input>(input.nodes)
  if (!given.length) return bad(p, 'give the nodes of the whole flow')
  const keys = new Set<string>()
  const laneNames = list<string>(input.lanes).map(str).filter(Boolean)
  const nodes: (ActivityNode & { key: string; lane: number })[] = []
  for (const [i, n] of given.entries()) {
    const kind = (n.kind === undefined ? 'action' : n.kind) as ActivityKind
    if (!ACT_KINDS.includes(kind)) return bad(p, `node ${i + 1}: kind is one of ${ACT_KINDS.join(', ')}`)
    const label = str(n.label)
    const key = str(n.key) || label || `${kind}${i}`
    if (keys.has(low(key))) return bad(p, `node ${i + 1}: the key "${key}" is used twice`)
    keys.add(low(key))
    const lane = n.lane === undefined ? 0 : laneNames.findIndex((l) => low(l) === low(str(n.lane)))
    if (laneNames.length && lane < 0) return bad(p, `node ${i + 1}: lane "${str(n.lane)}" is not in lanes`)
    const old = d.nodes.find((o) => o.kind === kind && o.label === label && !nodes.some((x) => x.id === o.id))
    nodes.push({
      ...(old ?? newActivityNode(i + 1, kind, 0, 0)),
      kind,
      label: kind === 'start' || kind === 'end' || kind === 'bar' ? '' : label,
      ...(n.vertical === true ? { vertical: true } : {}),
      ...(kind === 'object' && n.state !== undefined ? { state: str(n.state) } : {}),
      key,
      lane: Math.max(lane, 0),
    })
  }
  const ref = (v: unknown) => nodes.find((n) => low(n.key) === low(str(v))) ?? nodes.find((n) => n.label && low(n.label) === low(str(v)))
  const flows: ActivityFlow[] = []
  const rawFlows: Input[] = input.flows === undefined ? nodes.slice(1).map((n, i) => ({ from: nodes[i].key, to: n.key })) : list<Input>(input.flows)
  for (const [i, f] of rawFlows.entries()) {
    const a = ref(f.from)
    const b = ref(f.to)
    if (!a || !b) return bad(p, `flow ${i + 1}: "${str(f.from)}" → "${str(f.to)}" names a node that is not in nodes (use the key)`)
    const old = d.flows.find((o) => o.from === a.id && o.to === b.id && !flows.some((x) => x.id === o.id))
    flows.push({ ...(old ?? newFlow(a.id, b.id)), from: a.id, to: b.id, guard: str(f.guard) })
  }
  // Layout: rows down; with lanes, each node stands in the column of its lane.
  const laid = layoutActivity(nodes, flows, laneNames.length, (id) => nodes.find((n) => n.id === id)!.lane)
  const at = laid.at
  const lanes: ActivityLane[] = laneNames.map((name, c) => ({
    ...(d.lanes.find((l) => low(l.name) === low(name)) ?? { id: uid(), detail: '' }),
    id: d.lanes.find((l) => low(l.name) === low(name))?.id ?? uid(),
    name,
    x: laid.colX[c],
    y: 20,
    w: laid.colW[c],
    h: laid.height + 130,
  }))
  const out = nodes.map(({ key: _k, lane: _l, ...n }) => ({ ...n, ...(at.get(n.id) ?? { x: 0, y: 0 }) }))
  const next: ActivityDiagram = {
    ...d,
    nodes: out,
    flows,
    lanes,
    notes: pruneNotes(d.notes, new Set([...d.nodes, ...d.flows].map((x) => x.id).filter((id) => !out.some((n) => n.id === id) && !flows.some((f) => f.id === id)))),
  }
  return done(withDiagram(p, next), { nodes: out.length, flows: flows.length, lanes: lanes.length })
}

// ---------- state ----------

const START = '[*]'
const STATE_SIZE = (s: StateNode) => (s.kind === 'state' ? { w: 170, h: 56 + s.activities.split('\n').filter(Boolean).length * 18 } : s.kind === 'choice' ? { w: 44, h: 44 } : s.kind === 'fork' || s.kind === 'join' ? { w: 140, h: 14 } : { w: 30, h: 30 })

export function stateApply(p: Project, input: Input): UmlResult {
  const d = find(p, input.diagram, 'state') as StateDiagram | undefined
  if (!d) return bad(p, 'no state diagram with this id or name (use list_diagrams, or create_diagram with type "state")')
  const states: StateNode[] = []
  for (const [i, s] of list<Input>(input.states).entries()) {
    const name = str(s.name)
    const kind: StateKind = s.kind === 'choice' || s.kind === 'fork' || s.kind === 'join' ? s.kind : 'state'
    if (!name) return bad(p, `state ${i + 1} needs a name`)
    if (states.some((x) => low(x.name) === low(name))) return bad(p, `the state "${name}" is given twice`)
    const old = d.states.find((o) => o.kind === kind && low(o.name) === low(name) && !states.some((x) => x.id === o.id))
    states.push({ ...(old ?? newStateNode(i + 1, kind, 0, 0)), kind, name, ...(s.activities !== undefined ? { activities: text(s.activities) } : {}), w: 0, h: 0 })
  }
  const initial = () =>
    states.find((s) => s.kind === 'initial') ?? (states.push({ ...(d.states.find((o) => o.kind === 'initial') ?? newStateNode(0, 'initial', 0, 0)), w: 0, h: 0 }), states[states.length - 1])
  const final = () =>
    states.find((s) => s.kind === 'final') ?? (states.push({ ...(d.states.find((o) => o.kind === 'final') ?? newStateNode(0, 'final', 0, 0)), w: 0, h: 0 }), states[states.length - 1])
  const transitions: StateTransition[] = []
  for (const [i, t] of list<Input>(input.transitions).entries()) {
    const a = str(t.from) === START ? initial() : states.find((s) => s.kind !== 'initial' && s.kind !== 'final' && low(s.name) === low(str(t.from)))
    const b = str(t.to) === START ? final() : states.find((s) => s.kind !== 'initial' && s.kind !== 'final' && low(s.name) === low(str(t.to)))
    if (!a || !b) return bad(p, `transition ${i + 1}: "${str(t.from)}" → "${str(t.to)}" names a state that is not in states (use "[*]" for the start as "from" and the end as "to")`)
    const old = d.transitions.find((o) => o.from === a.id && o.to === b.id && o.trigger === str(t.trigger) && !transitions.some((x) => x.id === o.id))
    transitions.push({ ...(old ?? newTransition(a.id, b.id)), from: a.id, to: b.id, trigger: str(t.trigger), guard: str(t.guard), action: str(t.action) })
  }
  const rows = layers(states, transitions)
  const at = place(rows, new Map(states.map((s) => [s.id, STATE_SIZE(s)])), { dx: 250, dy: 90, x0: 40, y0: 40 }).at
  const out = states.map((s) => ({ ...s, ...(at.get(s.id) ?? { x: 0, y: 0 }) }))
  const gone = new Set([...d.states, ...d.transitions].map((x) => x.id).filter((id) => !out.some((s) => s.id === id) && !transitions.some((t) => t.id === id)))
  const next: StateDiagram = { ...d, states: out, transitions, notes: pruneNotes(d.notes, gone) }
  return done(withDiagram(p, next), { states: out.length, transitions: transitions.length })
}
