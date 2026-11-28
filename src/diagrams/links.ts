import type { Diagram, DiagramLink, DiagramType, Project } from '../types'
import { modelOf } from './models'

// Diagrams that point to another diagram, or to an element in one (a reference frame to a sequence diagram, an object to its class ...).
// A link is kept by id, so it follows a rename. Each kind says which links it has (`links`) and how to let go of one (`dropLinks`).

type Diagrams = Pick<Project, 'diagrams'>

const linksOf = (d: Diagram) => modelOf(d.type)?.links?.(d) ?? []

export const linkTarget = (p: Diagrams, l: DiagramLink) => p.diagrams.find((d) => d.id === l.diagram)

// The elements of a diagram that others can point to.
export const elementsOf = (d: Diagram) => modelOf(d.type)?.elements?.(d) ?? []

// The name a link shows now; undefined when what it points to is gone.
export function linkName(p: Diagrams, l: DiagramLink): string | undefined {
  const d = linkTarget(p, l)
  if (!d || !l.element) return d?.name
  return elementsOf(d).find((e) => e.id === l.element)?.name
}

// The diagrams to choose from for a link.
export const linkChoices = (p: Diagrams, types: DiagramType[], except?: string) => p.diagrams.filter((d) => types.includes(d.type) && d.id !== except)

// The other diagrams that point to a diagram.
export const referrers = (p: Diagrams, id: string) => p.diagrams.filter((d) => d.id !== id && linksOf(d).some((l) => l.diagram === id))

// Lets go of the links whose target is gone. Returns the same project when there are none.
export function pruneLinks<P extends Diagrams>(p: P): P {
  const alive = (l: DiagramLink) => linkName(p, l) !== undefined
  let changed = false
  const ids = new Set(p.diagrams.map((d) => d.id))
  const diagrams = p.diagrams.map((d) => {
    // Link objects whose diagram is gone go too (one not yet pointed anywhere stays).
    const notes = d.notes?.filter((n) => !n.link || ids.has(n.link))
    if (notes && notes.length !== d.notes.length) ((changed = true), (d = { ...d, notes } as Diagram))
    const drop = modelOf(d.type)?.dropLinks
    if (!drop || linksOf(d).every(alive)) return d
    changed = true
    return drop(d, alive)
  })
  return changed ? { ...p, diagrams } : p
}

export const removeDiagram = <P extends Diagrams>(p: P, id: string): P => pruneLinks({ ...p, diagrams: p.diagrams.filter((d) => d.id !== id) })
