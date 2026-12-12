import type { Diagram, Project } from '../types'
import { elementsOf } from '../diagrams/links'
export { DIAGRAM_DOC, normalizeDocs } from './normalize'
import { DIAGRAM_DOC } from './normalize'

// Detailed design in Markdown, kept per object in `diagram.docs` by the id the object has on the board (the same ids as the colours).

// The text of one object set (or cleared when empty); returns the same diagram when nothing changes.
export function withDoc(d: Diagram, id: string, md: string): Diagram {
  const text = md.trim() ? md : ''
  if ((d.docs?.[id] ?? '') === text) return d
  const { docs: _old, ...rest } = d
  const docs = { ...(d.docs ?? {}) }
  if (text) docs[id] = text
  else delete docs[id]
  return (Object.keys(docs).length ? { ...rest, docs } : rest) as Diagram
}

// Drops the docs of objects that are gone.
export function pruneDocs(docs: Record<string, string> | undefined, alive: Set<string>): Record<string, string> | undefined {
  if (!docs) return docs
  const kept = Object.fromEntries(Object.entries(docs).filter(([id]) => alive.has(id)))
  return Object.keys(kept).length === Object.keys(docs).length ? docs : kept
}

// The name of an object for a heading: what the kind or the project knows it by (a table, a class ...); empty when unknown.
export function docName(project: Pick<Project, 'entities' | 'tasks'>, d: Diagram, id: string): string {
  if (id === DIAGRAM_DOC) return d.name
  if (d.type === 'tasklist') return (project as Pick<Project, 'tasks' | 'entities'>).tasks?.find((t) => t.id === id)?.title ?? ''
  return elementsOf(d).find((e) => e.id === id)?.name || project.entities?.find((e) => e.id === id)?.physicalName || ''
}
