import type { Project } from '../types'

export interface Node {
  p: Project
  depth: number
}
// The family of the open project: its root and everything cut from it, as a tree (a parent that is gone ends the climb).
export function family(all: Project[], parents: Record<string, string>, currentId: string): Node[] {
  const byId = new Map(all.map((p) => [p.id, p]))
  let root = byId.get(currentId)
  while (root && parents[root.id] && byId.has(parents[root.id])) root = byId.get(parents[root.id])
  if (!root) return []
  const out: Node[] = []
  const walk = (p: Project, depth: number) => {
    out.push({ p, depth })
    for (const c of all.filter((x) => parents[x.id] === p.id).sort((a, b) => a.name.localeCompare(b.name))) walk(c, depth + 1)
  }
  walk(root, 0)
  return out
}
