import type { ActivityFlow, ActivityKind } from '../types'
import { LANE_W } from './activity/model'

// A layered layout for flows (the activity and state diagrams): rows by the longest way from a start, then the nodes of a row side by side.
interface LNode {
  id: string
}
// The nodes in rows (layers) by their longest way from a start; the lines that run back (loops) do not count. Within a row, in the order that keeps lines short.
export function layers(nodes: LNode[], edges: { from: string; to: string }[]): string[][] {
  const ids = new Set(nodes.map((n) => n.id))
  const out = new Map<string, string[]>(nodes.map((n) => [n.id, []]))
  const into = new Map<string, string[]>(nodes.map((n) => [n.id, []]))
  for (const e of edges) if (ids.has(e.from) && ids.has(e.to) && e.from !== e.to) (out.get(e.from)!.push(e.to), into.get(e.to)!.push(e.from))
  // Lines that close a loop (they lead back into the path being walked) are left out.
  const back = new Set<string>()
  const state = new Map<string, 1 | 2>()
  const walk = (n: string) => {
    state.set(n, 1)
    for (const m of out.get(n)!) {
      if (state.get(m) === 1) back.add(`${n}>${m}`)
      else if (!state.has(m)) walk(m)
    }
    state.set(n, 2)
  }
  const roots = nodes.filter((n) => !into.get(n.id)!.length)
  for (const n of [...roots, ...nodes]) if (!state.has(n.id)) walk(n.id)
  const preds = new Map(nodes.map((n) => [n.id, into.get(n.id)!.filter((f) => !back.has(`${f}>${n.id}`))]))
  const rank = new Map<string, number>()
  const rankOf = (n: string): number => {
    if (rank.has(n)) return rank.get(n)!
    rank.set(n, 0)
    const r = Math.max(-1, ...preds.get(n)!.map(rankOf)) + 1
    rank.set(n, r)
    return r
  }
  nodes.forEach((n) => rankOf(n.id))
  const rows: string[][] = []
  for (const n of nodes) (rows[rank.get(n.id)!] ??= []).push(n.id)
  const pos = new Map<string, number>()
  rows[0]?.forEach((id, i) => pos.set(id, i))
  for (let r = 1; r < rows.length; r++) {
    const bary = (id: string) => {
      const ps = preds.get(id)!.filter((p) => pos.has(p))
      return ps.length ? ps.reduce((a, p) => a + pos.get(p)!, 0) / ps.length : Infinity
    }
    rows[r] = rows[r]
      .map((id, i) => ({ id, i, b: bary(id) }))
      .sort((a, b) => (a.b === b.b ? a.i - b.i : a.b - b.b))
      .map((x) => x.id)
    rows[r].forEach((id, i) => pos.set(id, i))
  }
  return rows.filter(Boolean)
}

// Top-left corners: rows go down; in a row the nodes are centred side by side. `col` puts a node in a column (a swimlane) with its own width.
export function place(rows: string[][], size: Map<string, { w: number; h: number }>, o: { dx: number; dy: number; x0: number; y0: number; col?: Map<string, number>; colX?: number[]; colW?: number[] }) {
  const at = new Map<string, { x: number; y: number }>()
  const rowH = rows.map((r) => Math.max(...r.map((id) => size.get(id)!.h)))
  const centres = rows.map((r) => r.map((_, i) => (i - (r.length - 1) / 2) * o.dx))
  const minLeft = Math.min(...rows.flatMap((r, ri) => r.map((id, i) => centres[ri][i] - size.get(id)!.w / 2)))
  let y = o.y0
  rows.forEach((r, ri) => {
    if (o.col) {
      const per = new Map<number, string[]>()
      for (const id of r) per.set(o.col.get(id)!, [...(per.get(o.col.get(id)!) ?? []), id])
      for (const [c, ids] of per)
        ids.forEach((id, i) => at.set(id, { x: o.colX![c] + o.colW![c] / 2 + (i - (ids.length - 1) / 2) * o.dx - size.get(id)!.w / 2, y: y + (rowH[ri] - size.get(id)!.h) / 2 }))
    } else r.forEach((id, i) => at.set(id, { x: o.x0 + centres[ri][i] - size.get(id)!.w / 2 - minLeft, y: y + (rowH[ri] - size.get(id)!.h) / 2 }))
    y += rowH[ri] + o.dy
  })
  return { at, height: y - o.dy - o.y0 }
}

export const ACT_SIZE: Record<ActivityKind, { w: number; h: number }> = {
  start: { w: 36, h: 36 },
  end: { w: 36, h: 36 },
  action: { w: 180, h: 56 },
  decision: { w: 140, h: 70 },
  bar: { w: 160, h: 12 },
  object: { w: 150, h: 60 },
}

// The places of an activity diagram's nodes: rows down; with lanes (`laneCount` > 0), each node stands in the column of its lane (`laneOf`). Also the left and width of each lane column and the height the rows need.
export function layoutActivity(
  nodes: { id: string; kind: ActivityKind; vertical?: boolean }[],
  flows: Pick<ActivityFlow, 'from' | 'to'>[],
  laneCount: number,
  laneOf: (id: string) => number,
): { at: Map<string, { x: number; y: number }>; colX: number[]; colW: number[]; height: number } {
  const size = new Map(nodes.map((n) => [n.id, n.kind === 'bar' && n.vertical ? { w: ACT_SIZE.bar.h, h: ACT_SIZE.bar.w } : ACT_SIZE[n.kind]]))
  const rows = layers(nodes, flows)
  if (!laneCount) {
    const placed = place(rows, size, { dx: 240, dy: 56, x0: 40, y0: 40 })
    return { at: placed.at, colX: [], colW: [], height: placed.height }
  }
  const perLane = Array.from({ length: laneCount }, (_, c) => Math.max(1, ...rows.map((r) => r.filter((id) => laneOf(id) === c).length)))
  const colW = perLane.map((n) => Math.max(LANE_W, n * 220 + 40))
  const colX = colW.map((_, c) => 20 + colW.slice(0, c).reduce((a, b) => a + b, 0))
  const placed = place(rows, size, { dx: 220, dy: 56, x0: 0, y0: 90, col: new Map(nodes.map((n) => [n.id, laneOf(n.id)])), colX, colW })
  return { at: placed.at, colX, colW, height: placed.height }
}
