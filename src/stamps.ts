import type { Project } from './types'
import { classContentOf } from './diagrams/class/shared'

// When each shared object (table, actor, use case, class) was made and last changed: kept on the project by id, for sorting the lists.
// An object from before this was recorded has no stamp (it sorts as if it were the oldest).
export type Stamp = { c: number; u: number }

const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

// Compares the project before and after a change: new objects get a creation time, changed ones an update time. Returns `after` itself when nothing changed.
export function stamp(before: Project, after: Project, now = Date.now()): Project {
  const prev = new Map<string, unknown>()
  for (const e of before.entities) prev.set(e.id, e)
  for (const a of before.actors) prev.set(a.id, a)
  for (const u of before.useCases) prev.set(u.id, u)
  for (const d of before.diagrams) if (d.type === 'class') for (const c of d.classes) prev.set(c.id, classContentOf(c))
  const next = new Map<string, unknown>()
  for (const e of after.entities) next.set(e.id, e)
  for (const a of after.actors) next.set(a.id, a)
  for (const u of after.useCases) next.set(u.id, u)
  for (const d of after.diagrams) if (d.type === 'class') for (const c of d.classes) next.set(c.id, classContentOf(c))
  const old = after.stamps ?? {}
  let out: Record<string, Stamp> | null = null
  const set = (id: string, s: Stamp) => ((out ??= { ...old })[id] = s)
  for (const [id, v] of next) {
    if (!prev.has(id)) {
      if (!old[id]) set(id, { c: now, u: now })
    } else if (!same(prev.get(id), v)) set(id, { c: old[id]?.c ?? 0, u: now })
  }
  for (const id of Object.keys(old)) if (!next.has(id)) delete (out ??= { ...old })[id]
  return out ? { ...after, stamps: out } : after
}
