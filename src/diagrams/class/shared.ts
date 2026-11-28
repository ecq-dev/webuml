import { pruneNotes } from '../../board/noteData'
import { alignIds, memberLines } from './model'
import { reconcileIds } from './rows'
import type { ClassBox, ClassDiagram, Project } from '../../types'

// A class can lie on several class diagrams: the boxes that have the same id are one class. What it is (name, kind, members…) is the same
// on every diagram; where it lies, and whether its members are folded, belong to each diagram.
const CONTENT = ['name', 'kind', 'stereotype', 'attributes', 'operations', 'memberIds', 'typeParams', 'detail'] as const

const classDiagrams = (p: Project) => p.diagrams.filter((d): d is ClassDiagram => d.type === 'class')
// The part of a class that is the same on every diagram.
export const classContentOf = (c: ClassBox) => Object.fromEntries(CONTENT.map((k) => [k, c[k]]))
const sameContent = (a: ClassBox, b: ClassBox) => CONTENT.every((k) => (k === 'memberIds' ? JSON.stringify(a[k]) === JSON.stringify(b[k]) : a[k] === b[k]))

// A class whose members were written as text (not through the member icons) keeps the ids of the members that are still there.
function keepMemberIds(before: Project, after: Project): Project {
  let changed = false
  const diagrams = after.diagrams.map((d) => {
    if (d.type !== 'class') return d
    const old = new Map((before.diagrams.find((x) => x.id === d.id) as ClassDiagram | undefined)?.classes.map((c) => [c.id, c]))
    const classes = d.classes.map((c) => {
      const o = old.get(c.id)
      if (!o) return c
      let next = c
      for (const k of ['attributes', 'operations'] as const) {
        // The ids were handed on with the text by the member icons already when they differ from the old ones.
        if (o[k] !== c[k] && JSON.stringify(o.memberIds?.[k]) === JSON.stringify(c.memberIds?.[k]))
          next = { ...next, memberIds: { ...next.memberIds, [k]: reconcileIds(o[k], o.memberIds?.[k] ?? [], c[k]) } }
        else if (memberLines(c[k]).length !== (c.memberIds?.[k] ?? []).length) next = { ...next, memberIds: { ...next.memberIds, [k]: alignIds(c[k], c.memberIds?.[k]) } }
      }
      if (next !== c) changed = true
      return next
    })
    return classes.some((c, i) => c !== d.classes[i]) ? { ...d, classes } : d
  })
  return changed ? { ...after, diagrams } : after
}

// After a change: what was edited in a class is copied to the same class on the other diagrams.
export function propagateClasses(before: Project, after: Project): Project {
  if (before === after) return after
  after = keepMemberIds(before, after)
  const changed = new Map<string, ClassBox>()
  for (const d of classDiagrams(after)) {
    const old = new Map((before.diagrams.find((x) => x.id === d.id) as ClassDiagram | undefined)?.classes.map((c) => [c.id, c]))
    for (const c of d.classes) {
      const o = old.get(c.id)
      if (o && !sameContent(o, c)) changed.set(c.id, c)
    }
  }
  if (!changed.size) return after
  return {
    ...after,
    diagrams: after.diagrams.map((d) => {
      if (d.type !== 'class') return d
      if (!d.classes.some((c) => changed.has(c.id) && !sameContent(c, changed.get(c.id)!))) return d
      return { ...d, classes: d.classes.map((c) => (changed.has(c.id) && !sameContent(c, changed.get(c.id)!) ? { ...c, ...Object.fromEntries(CONTENT.map((k) => [k, changed.get(c.id)![k]])) } : c)) }
    }),
  }
}

// Every class of the project (the first box found stands for it) and the class diagrams it lies on.
export function projectClasses(p: Project): { box: ClassBox; diagrams: string[] }[] {
  const out = new Map<string, { box: ClassBox; diagrams: string[] }>()
  for (const d of classDiagrams(p)) for (const c of d.classes) (out.get(c.id) ?? out.set(c.id, { box: c, diagrams: [] }).get(c.id)!).diagrams.push(d.id)
  return [...out.values()]
}

// Puts the class (with the content it has elsewhere) on the diagram at a spot.
export function placeClass(p: Project, diagramId: string, id: string, at: { x: number; y: number }): Project {
  const found = projectClasses(p).find((c) => c.box.id === id)
  const target = p.diagrams.find((d) => d.id === diagramId)
  if (!found || target?.type !== 'class' || target.classes.some((c) => c.id === id)) return p
  return {
    ...p,
    diagrams: p.diagrams.map((d) => (d.id === diagramId && d.type === 'class' && !d.classes.some((c) => c.id === id) ? { ...d, classes: [...d.classes, { ...found.box, x: at.x, y: at.y }] } : d)),
  }
}

// Removes the class from every diagram, with the relations that end at it and the associations drawn through it.
export function purgeClass(p: Project, id: string): Project {
  return {
    ...p,
    diagrams: p.diagrams.map((d) => {
      if (d.type !== 'class' || !d.classes.some((c) => c.id === id)) return d
      const gone = new Set(d.relations.filter((r) => r.from === id || r.to === id).map((r) => r.id))
      return {
        ...d,
        classes: d.classes.filter((c) => c.id !== id),
        relations: d.relations.filter((r) => !gone.has(r.id)).map((r) => (r.via === id ? { ...r, via: '' } : r)),
        notes: pruneNotes(d.notes, new Set([id, ...gone])),
      }
    }),
  }
}
