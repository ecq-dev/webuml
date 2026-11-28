import type { Diagram, Project } from '../types'
import { normalizeDocs } from './normalize'

// The detailed design (Markdown) is kept apart from the rest of a project, in its own table (server) and store (browser): one row per object.
// In memory and in a project file it stays where it always was, in `diagram.docs`: these functions only take it out for storing and put it back.
export interface DocRow {
  diagramId: string
  objectId: string
  body: string
}
export const docKey = (r: Pick<DocRow, 'diagramId' | 'objectId'>) => `${r.diagramId}\u0000${r.objectId}`

// The project without its Markdown, and the Markdown as rows.
export function splitDocs(p: Project): { core: Project; rows: DocRow[] } {
  const rows: DocRow[] = []
  const diagrams = p.diagrams.map((d) => {
    if (!d.docs) return d
    for (const [objectId, body] of Object.entries(normalizeDocs(d.docs))) rows.push({ diagramId: d.id, objectId, body })
    const { docs: _d, ...rest } = d
    return rest as Diagram
  })
  return { core: rows.length || p.diagrams.some((d) => d.docs) ? { ...p, diagrams } : p, rows }
}

// The project with the rows put back as `diagram.docs`. What a (not yet split) project already holds stays unless a row replaces it.
export function joinDocs(core: Project, rows: DocRow[]): Project {
  if (!rows.length) return core
  const by = new Map<string, Record<string, string>>()
  for (const r of rows) by.set(r.diagramId, { ...(by.get(r.diagramId) ?? {}), [r.objectId]: r.body })
  return { ...core, diagrams: core.diagrams.map((d) => (by.has(d.id) ? ({ ...d, docs: { ...(d.docs ?? {}), ...by.get(d.id)! } } as Diagram) : d)) }
}

// What has to be written to go from the rows that are stored to the rows that are wanted: only what changed.
export function diffDocs(stored: DocRow[], wanted: DocRow[]): { upserts: DocRow[]; deletes: Pick<DocRow, 'diagramId' | 'objectId'>[] } {
  const have = new Map(stored.map((r) => [docKey(r), r.body]))
  const want = new Set(wanted.map(docKey))
  return {
    upserts: wanted.filter((r) => have.get(docKey(r)) !== r.body),
    deletes: stored.filter((r) => !want.has(docKey(r))).map(({ diagramId, objectId }) => ({ diagramId, objectId })),
  }
}

// The rows after a change that diffDocs describes (what the server sent as the texts that changed since the reader's rev).
export function applyDocs(rows: DocRow[], change: { upserts: DocRow[]; deletes: Pick<DocRow, 'diagramId' | 'objectId'>[] }): DocRow[] {
  const gone = new Set(change.deletes.map(docKey))
  const up = new Map(change.upserts.map((r) => [docKey(r), r]))
  const kept = rows.filter((r) => !gone.has(docKey(r)) && !up.has(docKey(r)))
  return [...kept, ...change.upserts]
}
