import { newBoxLink, newBoxNode } from '../diagrams/box/kit'
import { gitgraphConfig as c } from '../diagrams/gitgraph/def'
import type { BoxDiagram, BoxLink, BoxNode, Project } from '../types'
import type { UmlResult } from './uml'

// Writing a branch history diagram from the AI. It is written whole: the branches (horizontal lines, top to bottom), the commits in the order they happened
// (each on a branch, from left to right) and the lines between commits (merge / branch). Branches and commits that match by name keep their id and memo.
type Input = Record<string, any>
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const list = <T = any>(v: unknown): T[] => (Array.isArray(v) ? v : [])
const low = (s: string) => s.trim().toLowerCase()
const bad = (project: Project, message: string): UmlResult => ({ project, output: message, isError: true })

const LANE_H = 64
const COMMIT = 24
const STEP = 94
const LEFT = 40
const FIRST = 130

export function gitgraphApply(p: Project, d: BoxDiagram, input: Input): UmlResult {
  const names = list(input.branches).map((b) => str(typeof b === 'string' ? b : b?.name))
  if (!names.length || names.some((n) => !n)) return bad(p, 'give `branches`: the names of the branches (horizontal lines), top to bottom, e.g. ["main", "develop", "feature/login"]')
  if (new Set(names.map(low)).size !== names.length) return bad(p, 'branch names must be different')
  const commits = list<Input>(input.commits)
  const seen = new Set<string>()
  for (const m of commits) {
    const n = str(m.name)
    if (!n) return bad(p, 'every commit needs a name (its message, short and unique in the diagram, e.g. "ログインを追加")')
    if (seen.has(low(n))) return bad(p, `commit name "${n}" is used twice: commit names must be unique, because lines refer to commits by name`)
    seen.add(low(n))
    if (!names.some((b) => low(b) === low(str(m.branch)))) return bad(p, `commit "${n}": branch "${str(m.branch)}" is not in branches`)
  }
  const old = new Map(d.nodes.map((n) => [`${n.kind}:${low(n.name)}`, n]))
  const mk = (kind: string, name: string, x: number, y: number, extra: Partial<BoxNode> = {}): BoxNode => {
    const was = old.get(`${kind}:${low(name)}`)
    return { ...(was ?? newBoxNode(c, 1, kind, x, y)), name, x, y, ...(kind === 'lane' ? { w: extra.w ?? 0, h: LANE_H } : {}) }
  }
  const tagged = commits.filter((m) => str(m.tag)).length > 0
  const pitch = LANE_H + (tagged ? 56 : 20)
  const width = Math.max(980, FIRST + commits.length * STEP + 60)
  const lanes = names.map((n, i) => mk('lane', n, LEFT, 40 + i * pitch, { w: width }))
  const laneOf = (b: string) => lanes[names.findIndex((x) => low(x) === low(b))]
  const nodes: BoxNode[] = [...lanes]
  const commitNode = new Map<string, BoxNode>()
  commits.forEach((m, i) => {
    const lane = laneOf(str(m.branch))
    const node = mk('commit', str(m.name), LEFT + FIRST + i * STEP, Math.round(lane.y + LANE_H / 2 - COMMIT / 2))
    commitNode.set(low(node.name), node)
    nodes.push(node)
  })
  let links: BoxLink[] = []
  const keep = (from: string, to: string, type: string, label: string) => {
    const was = d.links.find((l) => l.from === from && l.to === to && l.type === type && l.label === label)
    links.push(was ?? { ...newBoxLink(c, from, to, type), label })
  }
  for (const m of commits) {
    const tag = str(m.tag)
    if (!tag) continue
    const at = commitNode.get(low(str(m.name)))!
    const t = mk('tag', tag, at.x + COMMIT / 2 - 45, laneOf(str(m.branch)).y + LANE_H + 10)
    nodes.push(t)
    keep(at.id, t.id, 'tagged', '')
  }
  // Commits that follow each other on one branch are joined by a plain line.
  const last = new Map<string, BoxNode>()
  for (const m of commits) {
    const key = low(str(m.branch))
    const n = commitNode.get(low(str(m.name)))!
    const prev = last.get(key)
    if (prev) keep(prev.id, n.id, 'merge', '')
    last.set(key, n)
  }
  for (const l of list<Input>(input.links)) {
    const a = commitNode.get(low(str(l.from)))
    const b = commitNode.get(low(str(l.to)))
    if (!a || !b) return bad(p, `link ${str(l.from)} → ${str(l.to)}: both ends must be commits of this diagram (the names in commits)`)
    const type = str(l.type) || 'merge'
    if (!c.links.some((k) => k.key === type)) return bad(p, `type of a link is one of ${c.links.map((k) => k.key).join(', ')} (tagged is made from a commit's tag)`)
    keep(a.id, b.id, type, str(l.label))
  }
  const next: BoxDiagram = { ...d, nodes, links }
  return {
    project: { ...p, diagrams: p.diagrams.map((x) => (x.id === d.id ? next : x)) },
    output: JSON.stringify({ ok: true, branches: lanes.length, commits: commits.length, lines_in_diagram: links.length }),
  }
}
