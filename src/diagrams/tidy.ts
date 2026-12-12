import { ACT_SIZE, layoutActivity } from './layers'
import dagre from '@dagrejs/dagre'
import type { ActivityDiagram, BoxDiagram, BoxNode, ClassDiagram, ComponentDiagram, CompNode, DeployNode, DeploymentDiagram, Entity, ErDiagram, MindmapDiagram, Project, StateDiagram, StateNode, UcDiagram } from '../types'
import { estimate as classSize } from './class/layout'
import { packageOf } from './class/model'
import { activityLines } from './state/model'
import { parentOf as stateParent } from './state/export'
import { artifactLines } from './deployment/model'
import { parentOf } from './deployment/export'
import { parentOf as componentParent } from './component/export'
import { parentOf as boxParent, sizeOf as boxSize, type BoxConfig } from './box/kit'

// Puts the boxes of a diagram in order (the lines then cross less and the boxes do not lie on each other): the boxes that are connected are laid in layers
// (dagre), the ones with no line go in a grid under them. Sizes come from the screen when it has measured them, else they are estimated from the text.
// The functions only move boxes (x, y) and the frame of a use case diagram; nothing else of the diagram changes.

export interface Box {
  id: string
  w: number
  h: number
}
export interface Link {
  from: string
  to: string
}
type Sizes = Map<string, { w: number; h: number }>
type Spot = { x: number; y: number }

// How the person wants the boxes laid (the tidy button's panel): which way the lines run, how far apart the boxes are (1 = the usual), and for a mind map whether the branches go to both sides.
export type TidyDir = 'LR' | 'TB' | 'RL' | 'BT'
export interface TidyOptions {
  dir?: TidyDir
  gap?: number
  sides?: 'both' | 'right'
}
// What a board's tidy panel offers: the direction (with the kind's usual one), the sides of a mind map; the spacing always. `key` keeps the last choice per kind.
export interface TidyMenu {
  key: string
  dir?: TidyDir
  // The directions offered (all four when not given).
  dirs?: TidyDir[]
  sides?: boolean
}
const gapOf = (o?: TidyOptions) => o?.gap ?? 1

export function layered(boxes: Box[], links: Link[], opt: { dir: TidyDir; nodesep: number; ranksep: number; cols?: number }): Map<string, Spot> {
  const ids = new Set(boxes.map((b) => b.id))
  const edges = links.filter((l) => ids.has(l.from) && ids.has(l.to) && l.from !== l.to)
  const linked = new Set(edges.flatMap((l) => [l.from, l.to]))
  const out = new Map<string, Spot>()
  const main = boxes.filter((b) => linked.has(b.id))
  let bottom = 0
  if (main.length) {
    const g = new dagre.graphlib.Graph()
    g.setGraph({ rankdir: opt.dir, nodesep: opt.nodesep, ranksep: opt.ranksep, marginx: 0, marginy: 0, ranker: 'network-simplex' })
    g.setDefaultEdgeLabel(() => ({}))
    for (const b of main) g.setNode(b.id, { width: b.w, height: b.h })
    for (const l of edges) g.setEdge(l.from, l.to)
    dagre.layout(g)
    for (const b of main) {
      const n = g.node(b.id)
      out.set(b.id, { x: Math.round(n.x - b.w / 2), y: Math.round(n.y - b.h / 2) })
      bottom = Math.max(bottom, n.y + b.h / 2)
    }
  }
  // The boxes without a line: a grid under the rest, about as wide as the rest (at least four across).
  const loose = boxes.filter((b) => !linked.has(b.id))
  if (loose.length) {
    const width = Math.max(...[...out.entries()].map(([id, p]) => p.x + (boxes.find((b) => b.id === id)?.w ?? 0)), 0)
    const cellW = Math.max(...loose.map((b) => b.w)) + opt.nodesep
    const cols = opt.cols ?? Math.max(4, Math.floor(width / cellW) || 1, Math.ceil(Math.sqrt(loose.length)))
    let y = main.length ? bottom + opt.ranksep : 0
    for (let i = 0; i < loose.length; i += cols) {
      const row = loose.slice(i, i + cols)
      row.forEach((b, j) => out.set(b.id, { x: j * cellW, y }))
      y += Math.max(...row.map((b) => b.h)) + opt.nodesep
    }
  }
  return out
}

// ---------- ER diagram ----------

const erSize = (e: Entity, pkOnly?: boolean) => {
  const rows = pkOnly ? e.columns.filter((c) => c.pk).length + 1 : e.columns.length
  const chars = Math.max(e.logicalName.length * 2, e.physicalName.length, ...e.columns.map((c) => c.logicalName.length * 2 + c.physicalName.length + c.type.length + 4))
  return { w: Math.min(420, Math.max(240, chars * 7 + 70)), h: 62 + rows * 25 }
}

export function tidyEr(p: Project, d: ErDiagram, sizes?: Sizes, o?: TidyOptions): ErDiagram {
  const ents = new Map(p.entities.map((e) => [e.id, e]))
  const boxes = d.placements.flatMap((pl) => {
    const e = ents.get(pl.entityId)
    if (!e) return []
    const s = sizes?.get(pl.entityId) ?? erSize(e, pl.pkOnly)
    return [{ id: pl.entityId, w: s.w, h: s.h }]
  })
  // A relation runs from the parent (the table that is pointed at) to the child that holds the key, so the children come after their parents.
  const at = layered(boxes, d.relations.map((r) => ({ from: r.from, to: r.to })), { dir: o?.dir ?? 'LR', nodesep: 70 * gapOf(o), ranksep: 130 * gapOf(o) })
  const x0 = 40
  const y0 = 40
  return { ...d, placements: d.placements.map((pl) => (at.has(pl.entityId) ? { ...pl, x: x0 + at.get(pl.entityId)!.x, y: y0 + at.get(pl.entityId)!.y } : pl)) }
}

// ---------- use case diagram ----------

const ucSize = (kind: 'actor' | 'usecase', name: string) => (kind === 'actor' ? { w: Math.max(90, name.length * 14 + 20), h: 110 } : { w: Math.min(360, Math.max(150, name.length * 15 + 56)), h: 70 })

// `dir` LR (the usual): the use cases in a column, the people on the left and the external systems on the right. TB: the use cases in a row, the people above and the systems below.
export function tidyUc(p: Project, d: UcDiagram, sizes?: Sizes, o?: TidyOptions): UcDiagram {
  const g = gapOf(o)
  const across = o?.dir === 'TB' || o?.dir === 'BT'
  const actors = new Map(p.actors.map((a) => [a.id, a]))
  const cases = new Map(p.useCases.map((u) => [u.id, u]))
  const nid = (q: UcDiagram['ucPlacements'][number]) => q.id ?? q.refId
  const kinds = new Map(d.ucPlacements.map((q) => [nid(q), q.kind]))
  const box = (q: UcDiagram['ucPlacements'][number]): Box | undefined => {
    const name = q.kind === 'actor' ? actors.get(q.refId)?.name : cases.get(q.refId)?.name
    if (name === undefined) return undefined
    const s = sizes?.get(nid(q)) ?? ucSize(q.kind, name)
    return { id: nid(q), w: s.w, h: s.h }
  }
  const people = d.ucPlacements.filter((q) => q.kind === 'actor' && actors.get(q.refId)?.kind !== 'system').flatMap((q) => box(q) ?? [])
  const systems = d.ucPlacements.filter((q) => q.kind === 'actor' && actors.get(q.refId)?.kind === 'system').flatMap((q) => box(q) ?? [])
  const rank = new Map([...people, ...systems].map((b, i) => [b.id, i]))
  // Which actors a use case is linked to (their order puts the use cases of one actor next to each other).
  const actorsOf = new Map<string, string[]>()
  for (const l of d.ucLinks) {
    const [a, u] = kinds.get(l.from) === 'actor' && kinds.get(l.to) === 'usecase' ? [l.from, l.to] : kinds.get(l.to) === 'actor' && kinds.get(l.from) === 'usecase' ? [l.to, l.from] : []
    if (a && u) actorsOf.set(u, [...(actorsOf.get(u) ?? []), a])
  }
  const key = (id: string) => Math.min(...(actorsOf.get(id) ?? []).map((a) => rank.get(a) ?? 99), 99)
  const ucs = d.ucPlacements
    .filter((q) => q.kind === 'usecase')
    .flatMap((q) => box(q) ?? [])
    .sort((a, b) => key(a.id) - key(b.id))
  // The use cases first (lines between them put the included ones after the others), in a column (or a row); then the actors beside them, each level with the use cases it is linked to.
  const inner = layered(
    ucs,
    d.ucLinks.filter((l) => kinds.get(l.from) === 'usecase' && kinds.get(l.to) === 'usecase'),
    across ? { dir: 'TB', nodesep: 36 * g, ranksep: 90 * g, cols: Math.max(1, ucs.length) } : { dir: 'LR', nodesep: 36 * g, ranksep: 90 * g, cols: 1 },
  )
  const ucSizeOf = new Map(ucs.map((b) => [b.id, b]))
  const top = frameTop(d)
  const spot = new Map<string, Spot>([...inner].map(([id, at]) => [id, { x: at.x, y: top + at.y }]))
  // Along: the axis the use cases run on (y in a column, x in a row); the actors go before and after them on the other axis.
  const along = (s: Spot) => (across ? s.x : s.y)
  const lenOf = (b: { w: number; h: number }) => (across ? b.w : b.h)
  const start = Math.min(...[...spot.values()].map((s) => (across ? s.y : s.x)), across ? top : 0)
  const end = Math.max(...[...spot].map(([id, s]) => (across ? s.y + (ucSizeOf.get(id)?.h ?? 0) : s.x + (ucSizeOf.get(id)?.w ?? 0))), across ? top : 0)
  const place = (list: Box[], side: (b: Box) => number) => {
    const wanted = list
      .map((b) => {
        const cs = [...actorsOf].filter(([, as]) => as.includes(b.id)).map(([u]) => (spot.has(u) ? along(spot.get(u)!) : across ? 0 : top) + lenOf(ucSizeOf.get(u) ?? { w: 0, h: 0 }) / 2)
        return { b, c: cs.length ? cs.reduce((s, v) => s + v, 0) / cs.length : across ? 0 : top }
      })
      .sort((m, n) => m.c - n.c)
    let floor = -Infinity
    for (const { b, c } of wanted) {
      const at = Math.max(c - lenOf(b) / 2, floor)
      spot.set(b.id, across ? { x: Math.round(at), y: side(b) } : { x: side(b), y: Math.round(at) })
      floor = at + lenOf(b) + 30 * g
    }
  }
  const off = 150 * g
  place(people, (b) => start - off - (across ? b.h : b.w))
  place(systems, () => end + off)
  const shiftX = Math.min(...[...spot.values()].map((s) => s.x))
  const shiftY = across ? Math.min(...[...spot.values()].map((s) => s.y)) - top - 20 : 0
  const ucPlacements = d.ucPlacements.map((q) => (spot.has(nid(q)) ? { ...q, x: Math.round(60 + spot.get(nid(q))!.x - shiftX), y: Math.round(spot.get(nid(q))!.y - shiftY) } : q))
  let boundaries = d.boundaries
  const frame = d.boundaries[0]
  if (frame && ucs.length) {
    const at = (id: string) => ucPlacements.find((q) => nid(q) === id)!
    const l = Math.min(...ucs.map((b) => at(b.id).x)) - 36
    const t = Math.min(...ucs.map((b) => at(b.id).y)) - 56
    const r = Math.max(...ucs.map((b) => at(b.id).x + b.w)) + 36
    const bt = Math.max(...ucs.map((b) => at(b.id).y + b.h)) + 36
    boundaries = [{ ...frame, x: l, y: t, w: r - l, h: bt - t }, ...d.boundaries.slice(1)]
  }
  return { ...d, ucPlacements, boundaries }
}

const frameTop = (d: UcDiagram) => (d.boundaries.length ? 100 : 40)

// ---------- diagrams whose boxes may hold other boxes (deployment, component, the box kinds) ----------

const PAD = 24
interface NBox {
  id: string
  x: number
  y: number
  w: number
  h: number
}
export interface NestedKit<N extends NBox> {
  nodesKey: string
  linksKey: string
  // The size of a box that holds nothing (what it needs for its text), and the height of the head of a box that holds others.
  leaf: (n: N) => { w: number; h: number }
  head: (n: N) => number
  // Who holds whom, as the boxes lie now.
  parentOf: (d: any, n: N) => string | undefined
  dir?: TidyDir
  // What lies inside a box goes under each other, as wide as the widest (the parts of a screen), instead of by the links.
  stacked?: boolean
}

// A box that holds others is given a size and its contents are laid out inside it, because a box is "inside" another by where it lies. `parents` says who holds whom
// (what the caller has just decided); else it is read from where the boxes lie now. Each level is laid out by its links (a link between boxes in different containers
// counts between the containers they are in).
export function tidyNested<N extends NBox, D extends Record<string, any>>(d: D, kit: NestedKit<N>, parents?: Map<string, string | undefined>, o?: TidyOptions): D {
  const all = d[kit.nodesKey] as N[]
  const links = d[kit.linksKey] as { from: string; to: string }[]
  const parent = parents ?? new Map(all.map((n) => [n.id, kit.parentOf(d, n)]))
  const kids = (id: string | undefined) => all.filter((n) => parent.get(n.id) === id)
  type Lay = { at: Map<string, Spot>; w: number; h: number; fill?: number }
  const dims = new Map<string, { w: number; h: number; head: number; inner?: Lay }>()
  const guard = new Set<string>()
  const dir = o?.dir ?? kit.dir ?? 'LR'
  const g = gapOf(o)
  function layLevel(members: N[], inside = false): Lay {
    if (kit.stacked && inside) {
      const sizes = members.map((m) => dimOf(m))
      const fill = Math.max(...sizes.map((z) => z.w))
      const at = new Map<string, Spot>()
      let y = 0
      members.forEach((m, i) => {
        at.set(m.id, { x: 0, y })
        y += sizes[i].h + 12 * g
      })
      return { at, w: fill, h: Math.max(0, y - 12 * g), fill }
    }
    const ids = new Set(members.map((m) => m.id))
    const owner = (id: string) => {
      for (let c: string | undefined = id, i = 0; c && i < 50; c = parent.get(c), i++) if (ids.has(c)) return c
      return undefined
    }
    const ls = links.flatMap((l) => {
      const a = owner(l.from)
      const b = owner(l.to)
      return a && b && a !== b ? [{ from: a, to: b }] : []
    })
    const boxes = members.map((m) => ({ id: m.id, ...dimOf(m) }))
    const at = layered(boxes, ls, { dir, nodesep: 36 * g, ranksep: (dir === 'TB' || dir === 'BT' ? 70 : 90) * g })
    return { at, w: Math.max(0, ...boxes.map((b) => (at.get(b.id)?.x ?? 0) + b.w)), h: Math.max(0, ...boxes.map((b) => (at.get(b.id)?.y ?? 0) + b.h)) }
  }
  function dimOf(n: N): { w: number; h: number } {
    const have = dims.get(n.id)
    if (have) return have
    const ch = guard.has(n.id) ? [] : kids(n.id)
    guard.add(n.id)
    let out: { w: number; h: number; head: number; inner?: Lay }
    if (!ch.length) out = { ...kit.leaf(n), head: 0 }
    else {
      const inner = layLevel(ch, true)
      const head = kit.head(n)
      out = { w: Math.max(200, inner.w + PAD * 2), h: head + inner.h + PAD, head, inner }
    }
    dims.set(n.id, out)
    return out
  }
  const placed = new Map<string, N>()
  const put = (members: N[], at: Map<string, Spot>, ox: number, oy: number, fill?: number) => {
    for (const m of members) {
      const s = at.get(m.id) ?? { x: 0, y: 0 }
      const info = dims.get(m.id) ?? { ...dimOf(m), head: 0 }
      const x = Math.round(ox + s.x)
      const y = Math.round(oy + s.y)
      if (info.inner) {
        placed.set(m.id, { ...m, x, y, w: fill ? Math.max(info.w, fill) : info.w, h: info.h })
        put(kids(m.id), info.inner.at, x + PAD, y + info.head, info.inner.fill)
      } else placed.set(m.id, fill ? { ...m, x, y, w: fill, h: info.h } : { ...m, x, y })
    }
  }
  const top = kids(undefined)
  put(top, layLevel(top).at, 40, 40)
  return { ...d, [kit.nodesKey]: all.map((n) => placed.get(n.id) ?? n) }
}

const textLines = (v: string) => v.split('\n').map((l) => l.trim()).filter(Boolean)

export const deploymentKit: NestedKit<DeployNode> = {
  nodesKey: 'nodes',
  linksKey: 'links',
  leaf: (n) => {
    const lines = [...artifactLines(n.attributes), ...(n.kind === 'database' ? [] : artifactLines(n.artifacts))]
    const chars = Math.max(n.name.length * 2, ...lines.map((l) => l.length))
    return { w: Math.max(n.w, Math.min(360, Math.max(180, chars * 8 + 36))), h: Math.max(n.h, 58 + lines.length * 18) }
  },
  head: (n) => 40 + artifactLines(n.artifacts).length * 18 + artifactLines(n.attributes).length * 18,
  parentOf: (d, n) => parentOf(d, n)?.id,
}
export const tidyDeployment = (d: DeploymentDiagram, parents?: Map<string, string | undefined>, o?: TidyOptions): DeploymentDiagram => tidyNested(d, deploymentKit, parents, o)

export const componentKit: NestedKit<CompNode> = {
  nodesKey: 'components',
  linksKey: 'links',
  leaf: (n) => ({ w: Math.max(n.w, Math.min(320, Math.max(160, n.name.length * 14 + 40))), h: Math.max(n.h, n.kind === 'interface' ? 44 : 60) }),
  head: () => 44,
  parentOf: (d, n) => componentParent(d, n)?.id,
}
export const tidyComponent = (d: ComponentDiagram, parents?: Map<string, string | undefined>, o?: TidyOptions): ComponentDiagram => tidyNested(d, componentKit, parents, o)

export const boxKit = (c: BoxConfig, type: BoxDiagram['type']): NestedKit<BoxNode> => ({
  nodesKey: 'nodes',
  linksKey: 'links',
  leaf: (n) => {
    const s = boxSize(c, n)
    const body = textLines(n.body)
    return { w: Math.max(n.w, s.width, Math.min(360, n.name.length * 14 + 40)), h: Math.max(n.h, s.height, body.length ? 44 + body.length * 18 : 0) }
  },
  head: (n) => 40 + textLines(n.body).length * 18,
  parentOf: (d, n) => boxParent(c, d, n)?.id,
  // Flows read top to bottom.
  stacked: type === 'wireframe',
  dir: ['flowchart', 'screenflow', 'sysmlaction', 'sysmlstate', 'overview'].includes(type) ? 'TB' : 'LR',
})
export const tidyBox = (c: BoxConfig, d: BoxDiagram, parents?: Map<string, string | undefined>, o?: TidyOptions): BoxDiagram => tidyNested(d, boxKit(c, d.type), parents, o)

// ---------- mind map ----------

const topicSize = (t: { text: string }) => ({ w: Math.min(320, Math.max(100, t.text.length * 14 + 30)), h: 36 })
const SLOT0 = 52
const GAP0 = 90

// Each centre in the middle, its branches alternately to the right and to the left (the first half of them to the right), each subtree growing outward and
// centred on its own children; several centres go under each other. Relation lines are not part of the tree.
export function tidyMindmap(d: MindmapDiagram, o?: TidyOptions): MindmapDiagram {
  // Wider spacing: the branches move outward more than they spread apart.
  const GAP = GAP0 * gapOf(o)
  const SLOT = Math.round(SLOT0 * (1 + (gapOf(o) - 1) / 2))
  const tree = d.branches.filter((b) => !b.rel)
  const byId = new Map(d.topics.map((t) => [t.id, t]))
  const kids = (id: string) => tree.filter((b) => b.from === id).flatMap((b) => (byId.has(b.to) ? [byId.get(b.to)!] : [])).sort((a, b) => a.y - b.y)
  const hasParent = new Set(tree.filter((b) => byId.has(b.from)).map((b) => b.to))
  const roots = d.topics.filter((t) => !hasParent.has(t.id)).sort((a, b) => a.y - b.y)
  const at = new Map<string, Spot>()
  const seen = new Set<string>()
  // The height a subtree needs, and where it puts its boxes (relative to the top of its block).
  const height = (t: { id: string }): number => {
    if (seen.has(t.id)) return SLOT
    seen.add(t.id)
    const ch = kids(t.id)
    const h = ch.length ? ch.reduce((s, c) => s + height(c), 0) : SLOT
    seen.delete(t.id)
    return h
  }
  const put = (t: (typeof d.topics)[number], side: 1 | -1, edge: number, top: number, guard: Set<string>) => {
    if (guard.has(t.id)) return
    const g = new Set(guard).add(t.id)
    const s = topicSize(t)
    const block = height(t)
    const x = side > 0 ? edge : edge - s.w
    at.set(t.id, { x, y: top + block / 2 - s.h / 2 })
    let y = top
    for (const c of kids(t.id)) {
      put(c, side, side > 0 ? x + s.w + GAP : x - GAP, y, g)
      y += height(c)
    }
  }
  let top = 40
  for (const r of roots) {
    const ch = kids(r.id)
    const half = o?.sides === 'right' ? ch.length : Math.ceil(ch.length / 2)
    const right = ch.filter((_, i) => i < half)
    const left = ch.filter((_, i) => i >= half)
    const sum = (l: typeof ch) => l.reduce((s, c) => s + height(c), 0)
    const block = Math.max(SLOT, sum(right), sum(left))
    const s = topicSize(r)
    const cx = 40 + (o?.sides === 'right' ? 0 : 420)
    at.set(r.id, { x: cx, y: top + block / 2 - s.h / 2 })
    let yr = top + (block - sum(right)) / 2
    for (const c of right) {
      put(c, 1, cx + s.w + GAP, yr, new Set([r.id]))
      yr += height(c)
    }
    let yl = top + (block - sum(left)) / 2
    for (const c of left) {
      put(c, -1, cx - GAP, yl, new Set([r.id]))
      yl += height(c)
    }
    top += block + 30
  }
  return { ...d, topics: d.topics.map((t) => (at.has(t.id) ? { ...t, x: Math.round(at.get(t.id)!.x), y: Math.round(at.get(t.id)!.y) } : t)) }
}

// ---------- activity ----------

// The nodes in rows down the flows, each in the column of the lane it is in (the lane that holds its centre, else the nearest one); the lanes are stretched to hold them. Lines that loop back do not count.
export function tidyActivity(d: ActivityDiagram): ActivityDiagram {
  if (!d.nodes.length) return d
  const lanes = [...d.lanes].sort((a, b) => a.x - b.x)
  const size = (n: ActivityDiagram['nodes'][number]) => (n.kind === 'bar' && n.vertical ? { w: ACT_SIZE.bar.h, h: ACT_SIZE.bar.w } : ACT_SIZE[n.kind])
  const laneIndex = new Map(
    d.nodes.map((n) => {
      const cx = n.x + size(n).w / 2
      const inside = lanes.findIndex((l) => cx >= l.x && cx <= l.x + l.w)
      const nearest = lanes.reduce((best, l, i) => (Math.abs(l.x + l.w / 2 - cx) < Math.abs(lanes[best].x + lanes[best].w / 2 - cx) ? i : best), 0)
      return [n.id, inside >= 0 ? inside : nearest] as const
    }),
  )
  const laid = layoutActivity(d.nodes, d.flows, lanes.length, (id) => laneIndex.get(id) ?? 0)
  return {
    ...d,
    nodes: d.nodes.map((n) => ({ ...n, x: Math.round(laid.at.get(n.id)?.x ?? n.x), y: Math.round(laid.at.get(n.id)?.y ?? n.y) })),
    lanes: d.lanes.map((l) => {
      const c = lanes.findIndex((x) => x.id === l.id)
      return { ...l, x: laid.colX[c], y: 20, w: laid.colW[c], h: laid.height + 130 }
    }),
  }
}

// ---------- class ----------

// The packages hold the classes whose centre lies in them (and smaller packages). A parent class comes before its children: inheritance and realization run from the child, so they are turned round.
export function tidyClass(d: ClassDiagram, o?: TidyOptions, sizes?: Sizes): ClassDiagram {
  const size = (c: ClassDiagram['classes'][number]) => sizes?.get(c.id) ?? classSize(c, d.show)
  type N = NBox & { pkg: boolean }
  const nodes: N[] = [
    ...d.packages.map((p) => ({ id: p.id, x: p.x, y: p.y, w: p.w, h: p.h, pkg: true })),
    ...d.classes.map((c) => ({ id: c.id, x: c.x, y: c.y, ...size(c), pkg: false })),
  ]
  const parents = new Map<string, string | undefined>()
  for (const c of d.classes) {
    const s = size(c)
    parents.set(c.id, packageOf(d.packages, c, { width: s.w, height: s.h })?.id)
  }
  for (const p of d.packages) parents.set(p.id, packageOf(d.packages.filter((q) => q.id !== p.id && q.w * q.h > p.w * p.h), p, { width: p.w, height: p.h })?.id)
  const links = d.relations.map((r) => (r.type === 'inheritance' || r.type === 'realization' ? { from: r.to, to: r.from } : { from: r.from, to: r.to }))
  const kit: NestedKit<N> = { nodesKey: 'nodes', linksKey: 'links', leaf: (n) => ({ w: n.w, h: n.h }), head: () => 40, parentOf: () => undefined, dir: 'TB' }
  const out = new Map(tidyNested({ nodes, links }, kit, parents, o).nodes.map((n) => [n.id, n]))
  return {
    ...d,
    classes: d.classes.map((c) => (out.has(c.id) ? { ...c, x: out.get(c.id)!.x, y: out.get(c.id)!.y } : c)),
    packages: d.packages.map((p) => (out.has(p.id) ? { ...p, x: out.get(p.id)!.x, y: out.get(p.id)!.y, w: out.get(p.id)!.w, h: out.get(p.id)!.h } : p)),
  }
}

// ---------- state machine ----------

const stateSize = (n: StateNode) => {
  if (n.kind === 'initial') return { w: 22, h: 22 }
  if (n.kind === 'final') return { w: 28, h: 28 }
  if (n.kind === 'choice') return { w: 40, h: 40 }
  if (n.kind === 'fork' || n.kind === 'join') return { w: 140, h: 14 }
  const acts = activityLines(n.activities)
  const chars = Math.max(n.name.length * 2, ...acts.map((l) => l.length))
  return { w: Math.max(n.w, Math.min(360, Math.max(120, chars * 7 + 30))), h: Math.max(n.h, 40 + (acts.length ? acts.length * 17 + 10 : 0)) }
}
// A composite state (a sized state that holds others) is laid out around its contents, as a node of a deployment diagram is.
export const stateKit = (sizes?: Sizes): NestedKit<StateNode> => ({
  nodesKey: 'states',
  linksKey: 'transitions',
  leaf: (n) => {
    const m = sizes?.get(n.id)
    return m ? { w: Math.max(n.w, m.w), h: Math.max(n.h, m.h) } : stateSize(n)
  },
  head: (n) => 36 + activityLines(n.activities).length * 17,
  parentOf: (d, n) => stateParent(d, n)?.id,
  dir: 'TB',
})
export const tidyState = (d: StateDiagram, o?: TidyOptions, sizes?: Sizes): StateDiagram => tidyNested(d, stateKit(sizes), undefined, o)
