import type { Diagram, Project } from '../types'
import type { UmlResult } from './uml'

// Writing a diagram of boxes that may hold other boxes (deployment, component and the box kinds: package, object, flowchart ...): the AI names the boxes (with the box that holds
// each, and the lines between them); ids and places are made here. Boxes and lines are added to and changed by name. A box that holds others is given a size and its contents
// are laid out inside it, because a box is "inside" another by where it lies.
type Input = Record<string, any>
type Node = { id: string; name: string; kind: string; x: number; y: number; w: number; h: number }
type Line = { id: string; from: string; to: string; type: string; label: string }

export interface ApplyKit<N extends Node, L extends Line, D extends Diagram> {
  nodesKey: string
  linksKey: string
  kinds: string[]
  linkTypes: string[]
  linkDefault: string
  canHold: (n: N) => boolean
  make: (n: number, kind: string | undefined) => N
  // The fields besides name, kind and holder, from what the AI gave.
  patch: (cur: N, input: Input) => N
  makeLine: (from: string, to: string, type: string, input: Input) => L
  tidy: (d: D, parents: Map<string, string | undefined>) => D
  parentOf: (d: D, n: N) => string | undefined
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const list = <T = any>(v: unknown): T[] => (Array.isArray(v) ? v : [])
const low = (s: string) => s.trim().toLowerCase()
const bad = (project: Project, message: string): UmlResult => ({ project, output: message, isError: true })

export function nestedApply<N extends Node, L extends Line, D extends Diagram>(p: Project, d: D, input: Input, kit: ApplyKit<N, L, D>): UmlResult {
  const before = (d as any)[kit.nodesKey] as N[]
  let nodes: N[] = [...before]
  const byName = (n: unknown) => nodes.find((x) => low(x.name) === low(str(n)))
  const wasEmpty = before.length === 0
  const parents = new Map<string, string | undefined>(before.map((n) => [n.id, kit.parentOf(d, n)]))
  let regroup = false

  const given = list<Input>(input.nodes)
  for (const n of given) {
    if (!str(n.name)) return bad(p, 'every node needs a name')
    if (n.kind !== undefined && !kit.kinds.includes(n.kind)) return bad(p, `kind of "${str(n.name)}" is one of ${kit.kinds.join(', ')}`)
    const cur = byName(n.name)
    const base: N = cur ?? { ...kit.make(nodes.length + 1, n.kind), name: str(n.name) }
    const upd = kit.patch({ ...base, ...(n.kind !== undefined ? { kind: n.kind as string } : {}) }, n)
    nodes = cur ? nodes.map((x) => (x.id === cur.id ? upd : x)) : [...nodes, upd]
  }
  for (const n of given) {
    if (n.parent === undefined) continue
    const me = byName(n.name)!
    const up = str(n.parent) ? byName(n.parent) : undefined
    if (str(n.parent) && !up) return bad(p, `parent "${str(n.parent)}" of "${str(n.name)}" is not in this diagram (give it in nodes too)`)
    if (up && !kit.canHold(up)) return bad(p, `"${up.name}" (${up.kind}) cannot hold other nodes`)
    for (let c: N | undefined = up, i = 0; c; c = nodes.find((x) => x.id === parents.get(c!.id)), i++) if (c.id === me.id || i > 50) return bad(p, `"${str(n.name)}" cannot be put inside itself`)
    parents.set(me.id, up?.id)
    regroup = true
  }
  for (const n of nodes) if (!parents.has(n.id)) parents.set(n.id, undefined)

  const gone = new Set(list(input.remove_nodes).map((x) => byName(x)?.id).filter((x): x is string => !!x))
  nodes = nodes.filter((n) => !gone.has(n.id))
  let links = ((d as any)[kit.linksKey] as L[]).filter((l) => !gone.has(l.from) && !gone.has(l.to))
  for (const [id, up] of parents) if (up && gone.has(up)) parents.set(id, undefined)

  for (const l of list<Input>(input.links)) {
    const a = byName(l.from)
    const b = byName(l.to)
    if (!a || !b) return bad(p, `link ${str(l.from)} → ${str(l.to)}: both ends must be nodes of this diagram (give them in nodes too)`)
    if (l.type !== undefined && !kit.linkTypes.includes(l.type)) return bad(p, `type of a link is one of ${kit.linkTypes.join(', ')}`)
    const type = (l.type as string | undefined) ?? kit.linkDefault
    const label = str(l.label)
    if (!links.some((x) => x.from === a.id && x.to === b.id && x.type === type && x.label === label)) links = [...links, { ...kit.makeLine(a.id, b.id, type, l), label }]
  }

  let next = { ...d, [kit.nodesKey]: nodes, [kit.linksKey]: links } as D
  let laidOut = false
  if (wasEmpty || regroup) {
    next = kit.tidy(next, parents)
    laidOut = true
  } else {
    // New nodes with no holder go in a row under what is there.
    const fresh = nodes.filter((n) => !before.some((x) => x.id === n.id))
    const bottom = Math.max(0, ...before.map((n) => n.y + (n.h || 120)))
    next = { ...next, [kit.nodesKey]: nodes.map((n) => (fresh.includes(n) ? { ...n, x: 40 + fresh.indexOf(n) * 240, y: bottom + 60 } : n)) } as D
  }
  const out = next as any
  return {
    project: { ...p, diagrams: p.diagrams.map((x) => (x.id === d.id ? next : x)) },
    output: JSON.stringify({ ok: true, nodes_in_diagram: out[kit.nodesKey].length, links_in_diagram: out[kit.linksKey].length, removed: gone.size, ...(laidOut ? { laid_out: true } : {}) }),
  }
}
