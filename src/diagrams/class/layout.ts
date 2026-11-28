import type { ClassBox, ClassDiagram, ClassPackage } from '../../types'
import { memberLines, packageOf } from './model'

// Puts the classes in layers by their hierarchy: parents above children (inheritance, realization; a whole above its parts).
// Sizes are estimated from the text, as the layout runs on the data and not on what the screen measured.

const GAP_X = 50
const GAP_Y = 90
const PAD = 28
const TITLE = 40

export const estimate = (c: ClassBox, show: ClassDiagram['show']) => {
  const attrs = memberLines(c.attributes)
  const ops = memberLines(c.operations)
  const lines = show === 'name' || c.fold ? [] : [...attrs, ...(show === 'all' ? ops : [])]
  const chars = Math.max(c.name.length + c.typeParams.length + 2, ...lines.map((l) => l.length))
  const full = c.kind === 'class' || c.kind === 'abstract'
  const sections = show === 'name' || c.fold ? 0 : show === 'attrs' ? (full || attrs.length ? 1 : 0) : full ? 2 : (attrs.length ? 1 : 0) + (ops.length ? 1 : 0)
  return { w: Math.min(360, Math.max(160, chars * 8 + 28)), h: 38 + (c.kind === 'interface' || c.kind === 'enum' ? 14 : 0) + lines.length * 18 + sections * 12 }
}

type Placed = Map<string, { x: number; y: number }>

// One group of classes laid out from (0, 0).
function layer(classes: ClassBox[], d: ClassDiagram): { at: Placed; w: number; h: number } {
  const ids = new Set(classes.map((c) => c.id))
  const parent = new Map<string, string>()
  for (const r of d.relations) {
    if (!ids.has(r.from) || !ids.has(r.to) || r.from === r.to) continue
    const [child, up] = r.type === 'inheritance' || r.type === 'realization' ? [r.from, r.to] : r.type === 'aggregation' || r.type === 'composition' ? [r.to, r.from] : []
    if (child && up && !parent.has(child)) parent.set(child, up)
  }
  // A ring of parents is cut where it closes.
  for (const c of classes) {
    const seen = new Set([c.id])
    for (let up = parent.get(c.id); up; up = parent.get(up)) {
      if (seen.has(up)) {
        parent.delete(c.id)
        break
      }
      seen.add(up)
    }
  }
  const kids = new Map<string, ClassBox[]>()
  for (const c of classes) {
    const up = parent.get(c.id)
    if (up) kids.set(up, [...(kids.get(up) ?? []), c])
  }
  const size = new Map(classes.map((c) => [c.id, estimate(c, d.show)]))
  const level = new Map<string, number>()
  const roots = classes.filter((c) => !parent.has(c.id))
  const walk = (c: ClassBox, n: number) => {
    level.set(c.id, n)
    for (const k of kids.get(c.id) ?? []) walk(k, n + 1)
  }
  roots.forEach((r) => walk(r, 0))
  const rowH: number[] = []
  for (const c of classes) rowH[level.get(c.id)!] = Math.max(rowH[level.get(c.id)!] ?? 0, size.get(c.id)!.h)
  const top: number[] = []
  rowH.reduce((y, h, i) => ((top[i] = y), y + h + GAP_Y), 0)
  const at: Placed = new Map()
  let cursor = 0
  // A class is centred over its children; a class with none takes the next free place of its row.
  const place = (c: ClassBox): { left: number; right: number } => {
    const me = size.get(c.id)!
    const list = kids.get(c.id) ?? []
    if (!list.length) {
      const x = cursor
      cursor += me.w + GAP_X
      at.set(c.id, { x, y: top[level.get(c.id)!] })
      return { left: x, right: x + me.w }
    }
    const spans = list.map(place)
    const mid = (spans[0].left + spans[spans.length - 1].right) / 2
    const x = Math.max(mid - me.w / 2, 0)
    at.set(c.id, { x, y: top[level.get(c.id)!] })
    // A wide parent over a narrow child pushes the next tree away.
    cursor = Math.max(cursor, x + me.w + GAP_X)
    return { left: Math.min(x, spans[0].left), right: Math.max(x + me.w, spans[spans.length - 1].right) }
  }
  roots.forEach(place)
  const w = Math.max(0, ...classes.map((c) => at.get(c.id)!.x + size.get(c.id)!.w))
  const h = rowH.reduce((a, b) => a + b, 0) + Math.max(0, rowH.length - 1) * GAP_Y
  return { at, w, h }
}

// Every package (and the classes outside them) is laid out on its own, side by side; a package is fitted around its classes.
export function layoutClasses(d: ClassDiagram): ClassDiagram {
  const home = (c: ClassBox): ClassPackage | undefined => {
    const s = estimate(c, d.show)
    return packageOf(d.packages, c, { width: s.w, height: s.h })
  }
  const groups: { pkg?: ClassPackage; classes: ClassBox[] }[] = [...d.packages.map((p) => ({ pkg: p as ClassPackage | undefined, classes: [] as ClassBox[] })), { pkg: undefined, classes: [] }]
  for (const c of d.classes) (groups.find((g) => g.pkg?.id === home(c)?.id) ?? groups[groups.length - 1]).classes.push(c)
  const pos = new Map<string, { x: number; y: number }>()
  const frames = new Map<string, Pick<ClassPackage, 'x' | 'y' | 'w' | 'h'>>()
  let x0 = 40
  for (const g of groups) {
    if (!g.classes.length) {
      if (g.pkg) frames.set(g.pkg.id, { x: x0, y: 40, w: g.pkg.w, h: g.pkg.h })
      if (g.pkg) x0 += g.pkg.w + GAP_X * 2
      continue
    }
    const { at, w, h } = layer(g.classes, d)
    const inset = g.pkg ? PAD : 0
    for (const [id, p] of at) pos.set(id, { x: x0 + inset + p.x, y: 40 + (g.pkg ? TITLE : 0) + inset + p.y })
    if (g.pkg) frames.set(g.pkg.id, { x: x0, y: 40, w: w + inset * 2, h: h + TITLE + inset * 2 })
    x0 += w + inset * 2 + GAP_X * 2
  }
  return {
    ...d,
    classes: d.classes.map((c) => ({ ...c, ...(pos.get(c.id) ?? {}) })),
    packages: d.packages.map((p) => ({ ...p, ...(frames.get(p.id) ?? {}) })),
  }
}
