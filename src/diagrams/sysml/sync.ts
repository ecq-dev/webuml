import { oneLine } from '../../board/text'
import type { BoxDiagram, BoxLink, BoxNode } from '../../types'
import { kindDef, newBoxLink, newBoxNode, parentOf, sizeOf, type BoxConfig } from '../box/kit'
import type { Problem } from './parse'
import type { PLink, PNode, Parsed } from './read'

// A text edited by hand is carried over to the diagram as the difference between the text written from the diagram (before) and the text now (after):
// only what the edit changed is touched, so whatever the text cannot say (positions, sizes, notes, a line the text leaves out) stays as it is.

export interface Syncer {
  read: (src: string, d: BoxDiagram) => Parsed
  write: (c: BoxConfig, d: BoxDiagram) => string
  // The name each box of the diagram has in its text.
  keys: (c: BoxConfig, d: BoxDiagram) => Map<string, string>
}

export interface SyncResult {
  diagram: BoxDiagram
  problems: Problem[]
  changed: boolean
}

const PAD = 24
const HEAD = 44
const GAP = 24

const linkKey = (l: PLink) => `${l.type}\u0000${l.from}\u0000${l.to}`

export function syncFromText(c: BoxConfig, d: BoxDiagram, text: string, s: Syncer): SyncResult {
  const after = s.read(text, d)
  if (after.problems.some((p) => p.severity === 'error')) return { diagram: d, problems: after.problems, changed: false }
  const before = s.read(s.write(c, d), d)
  const keys = s.keys(c, d)

  const had = new Map(before.nodes.map((n) => [n.key, n]))
  const has = new Map(after.nodes.map((n) => [n.key, n]))
  // One box that went and one that came, of the same kind and place: the same box under another name.
  const gone = before.nodes.filter((n) => !has.has(n.key))
  const came = after.nodes.filter((n) => !had.has(n.key))
  const renamed = new Map<string, string>()
  for (const g of gone) {
    const same = (n: PNode) => n.kind === g.kind && n.parent === g.parent
    const to = came.filter(same)
    if (gone.filter(same).length === 1 && to.length === 1 && [...keys.values()].includes(g.key)) renamed.set(g.key, to[0].key)
  }
  const now = (k: string) => renamed.get(k) ?? k

  let nodes = d.nodes.map((n) => ({ ...n }))
  const idsOf = (key: string) => nodes.filter((n) => keys.get(n.id) === key).map((n) => n.id)
  const keyOf = new Map(keys)
  const fresh = new Set<string>()
  const moved = new Set<string>()
  let count = nodes.length
  const idByKey = new Map<string, string>()

  const edit = (id: string, f: (n: BoxNode) => BoxNode) => (nodes = nodes.map((n) => (n.id === id ? f(n) : n)))
  const withKind = (k: string) => c.kinds.some((x) => x.key === k)

  for (const g of gone) {
    if (renamed.has(g.key)) continue
    const dead = new Set(idsOf(g.key))
    nodes = nodes.filter((n) => !dead.has(n.id))
  }
  for (const n of after.nodes) {
    const old = [...renamed].find(([, to]) => to === n.key)?.[0]
    const prev = had.get(old ?? n.key)
    if (!prev) {
      const made = { ...newBoxNode(c, ++count, withKind(n.kind) ? n.kind : c.kinds[0].key, 0, 0), name: n.name }
      const k = kindDef(c, made.kind)
      nodes.push({ ...made, stereotype: k.editStereotype ? n.stereotype : '', body: k.body ? n.body : '' })
      fresh.add(made.id)
      keyOf.set(made.id, n.key)
      idByKey.set(n.key, made.id)
      continue
    }
    const id = idsOf(prev.key)[0]
    if (!id) continue
    if (old) keyOf.set(id, n.key)
    idByKey.set(n.key, id)
    edit(id, (x) => {
      const k = withKind(n.kind) && n.kind !== prev.kind ? n.kind : x.kind
      const def = kindDef(c, k)
      return {
        ...x,
        kind: k,
        name: n.name !== prev.name ? n.name : x.name,
        stereotype: def.editStereotype && n.stereotype !== prev.stereotype ? n.stereotype : x.stereotype,
        body: def.body && n.body !== prev.body ? n.body : x.body,
      }
    })
    if (n.parent !== (old ? renamed.get(prev.parent ?? '') ?? prev.parent : prev.parent) && n.parent !== prev.parent) moved.add(id)
  }
  const ids = (key: string) => idByKey.get(key) ?? idsOf(key)[0]

  // Lines.
  const alive = new Set(nodes.map((n) => n.id))
  const keyNow = (id: string) => keyOf.get(id) ?? ''
  const hadLinks = new Map(before.links.map((l) => [linkKey({ ...l, from: now(l.from), to: now(l.to) }), l]))
  const hasLinks = new Map(after.links.map((l) => [linkKey(l), l]))
  let links: BoxLink[] = d.links.filter((l) => alive.has(l.from) && alive.has(l.to)).map((l) => ({ ...l }))
  const shared = (l: BoxLink) => linkKey({ type: l.type, from: keyNow(l.from), to: keyNow(l.to), label: '', toEnd: '' })
  links = links.filter((l) => {
    const k = shared(l)
    return !(hadLinks.has(k) && !hasLinks.has(k))
  })
  for (const [k, l] of hasLinks) {
    const mine = links.filter((x) => shared(x) === k)
    const was = hadLinks.get(k)
    if (mine.length) {
      if (was && (oneLine(was.label) !== oneLine(l.label) || was.toEnd !== l.toEnd)) {
        const first = mine[0]
        links = links.map((x) => (x.id === first.id ? { ...x, label: l.label, toEnd: l.toEnd } : x))
      }
      continue
    }
    if (was) continue
    const from = ids(l.from)
    const to = ids(l.to)
    if (!from || !to) continue
    links.push({ ...newBoxLink(c, from, to, l.type), label: l.label, toEnd: l.toEnd })
  }

  // Positions for what came or moved.
  nodes = place(c, d, nodes, after.nodes, idByKey, fresh, moved)
  const next: BoxDiagram = { ...d, nodes, links }
  return { diagram: next, problems: after.problems, changed: JSON.stringify([nodes, links]) !== JSON.stringify([d.nodes, d.links]) }
}

type Rect = { x: number; y: number; w: number; h: number }
const sized = (c: BoxConfig, n: BoxNode): Rect => ({ x: n.x, y: n.y, w: n.w || sizeOf(c, n).width, h: n.h || sizeOf(c, n).height })

// New boxes go inside the box their text puts them in (below what is there), or below everything; a box moved into another goes the same way.
function place(c: BoxConfig, old: BoxDiagram, all: BoxNode[], parsed: PNode[], idByKey: Map<string, string>, fresh: Set<string>, moved: Set<string>): BoxNode[] {
  const todo = new Set([...fresh, ...moved])
  if (!todo.size) return all
  const byId = new Map(all.map((n) => [n.id, { ...n }]))
  const node = (key: string | undefined) => (key && idByKey.has(key) ? byId.get(idByKey.get(key)!) : undefined)
  const holder = (n: PNode) => {
    const p = node(n.parent)
    return p && kindDef(c, p.kind).holds && !todo.has(p.id) ? p : undefined
  }
  const childrenOf = (id: string) => parsed.filter((n) => todo.has(idByKey.get(n.key) ?? '') && idByKey.get(n.parent ?? '') === id)

  // Sizes: a box that holds new boxes is as big as they need.
  const size = new Map<string, { w: number; h: number }>()
  const measure = (id: string): { w: number; h: number } => {
    const n = byId.get(id)!
    const kids = childrenOf(id)
    const own = { w: n.w || sizeOf(c, n).width, h: n.h || sizeOf(c, n).height }
    if (!kids.length) return own
    const sub = kids.map((k) => measure(idByKey.get(k.key)!))
    const w = Math.max(own.w, ...sub.map((s) => s.w + PAD * 2))
    const h = Math.max(own.h, HEAD + sub.reduce((a, s) => a + s.h + GAP, 0) + PAD - GAP)
    size.set(id, { w, h })
    return { w, h }
  }
  const put = (id: string, x: number, y: number) => {
    const n = byId.get(id)!
    const dx = x - n.x
    const dy = y - n.y
    // A box that was already there takes what lies inside it along.
    if (!fresh.has(id)) for (const m of old.nodes) if (m.id !== id && parentOf(c, old, m)?.id === id) Object.assign(byId.get(m.id)!, { x: byId.get(m.id)!.x + dx, y: byId.get(m.id)!.y + dy })
    const s = size.get(id)
    Object.assign(n, { x, y, ...(s ? { w: s.w, h: s.h } : {}) })
    let at = y + HEAD
    for (const k of childrenOf(id)) {
      const kid = idByKey.get(k.key)!
      const h = measure(kid).h
      put(kid, x + PAD, at)
      at += h + GAP
    }
  }

  const rect = (id: string) => sized(c, byId.get(id)!)
  const others = [...byId.values()].filter((n) => !todo.has(n.id))
  let bottom = Math.max(0, ...others.map((n) => sized(c, n).y + sized(c, n).h))
  const left = others.length ? Math.min(...others.map((n) => n.x)) : 40
  let cursor = left
  const rowTop = others.length ? bottom + GAP * 2 : 40
  let y = rowTop
  let rowH = 0
  const filled = new Map<string, number>()
  for (const n of parsed) {
    const id = idByKey.get(n.key)
    if (!id || !todo.has(id)) continue
    const parentKeyId = idByKey.get(n.parent ?? '')
    if (parentKeyId && todo.has(parentKeyId)) continue
    const dims = measure(id)
    const p = holder(n)
    if (p) {
      const r = rect(p.id)
      if (!p.w) Object.assign(p, { w: r.w, h: r.h })
      const below = filled.get(p.id) ?? Math.max(p.y + HEAD, ...old.nodes.filter((m) => !todo.has(m.id) && parentOf(c, old, m)?.id === p.id).map((m) => rect(m.id).y + rect(m.id).h + GAP))
      put(id, p.x + PAD, below)
      filled.set(p.id, below + dims.h + GAP)
      p.w = Math.max(p.w, dims.w + PAD * 2)
      p.h = Math.max(p.h, below + dims.h + PAD - p.y)
      // The box that holds this one's holder grows with it.
      const outer = parentOf(c, { nodes: [...byId.values()] }, p)
      if (outer) {
        const u = byId.get(outer.id)!
        const cur = rect(p.id)
        u.w = Math.max(u.w, cur.x + cur.w + PAD - u.x)
        u.h = Math.max(u.h, cur.y + cur.h + PAD - u.y)
      }
      continue
    }
    if (cursor + dims.w > left + 1400 && cursor > left) {
      cursor = left
      y += rowH + GAP * 2
      rowH = 0
    }
    put(id, cursor, y)
    cursor += dims.w + GAP * 2
    rowH = Math.max(rowH, dims.h)
    bottom = Math.max(bottom, y + rowH)
  }
  return all.map((n) => byId.get(n.id) ?? n)
}
