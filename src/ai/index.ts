import { elementsOf } from '../diagrams/links'
import { modelOf } from '../diagrams/models'
import { ucToMarkdown } from '../diagrams/usecase/definition'
import { DIAGRAM_DOC } from '../docs/docs'
import type { ClassDiagram, Column, Diagram, Entity, ErDiagram, Project, UcDiagram } from '../types'

// A map of a project for an AI that reads it a piece at a time: every diagram with its objects (a table, a class, a use case ...) in one line each,
// and a search over all the text. Read-only and computed on the spot from the project, so there is nothing to keep in step.

export interface Obj {
  id: string
  name: string
  // What it is, in a few words.
  gist: string
  // The text that is searched and read besides the name: members, fields.
  body: string
  // The Markdown detail written for it (empty when none).
  doc: string
  // Names of the objects it points to (a foreign key, a relation, a related use case).
  refs: string[]
}

const one = (s: string) => s.replace(/\s+/g, ' ').trim()
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s)
const lowercase = (s: string) => s.toLowerCase()

const colText = (c: Column) => `${c.physicalName}${c.logicalName ? ` (${c.logicalName})` : ''} ${c.type}${c.length ? `(${c.length})` : ''}${c.pk ? ' PK' : ''}${c.notNull && !c.pk ? ' NOT NULL' : ''}`
const entityName = (e: Entity) => (e.logicalName && e.logicalName !== e.physicalName ? `${e.physicalName} (${e.logicalName})` : e.physicalName)

// The objects of one diagram. A kind this does not know has none: the one-line summary of the kind stands for it.
export function objectsOf(p: Project, d: Diagram): Obj[] {
  const doc = (id: string) => d.docs?.[id] ?? ''
  if (d.type === 'er') {
    const ids = new Set((d as ErDiagram).placements.map((x) => x.entityId))
    return p.entities
      .filter((e) => ids.has(e.id))
      .map((e) => ({
        id: e.id,
        name: entityName(e),
        gist: `${e.kind}, ${e.columns.length} columns${e.comment ? `, ${clip(one(e.comment), 40)}` : ''}`,
        body: [e.comment, ...e.columns.map(colText)].filter(Boolean).join('\n'),
        doc: doc(e.id),
        refs: (e.foreignKeys ?? []).map((f) => f.ref.table),
      }))
  }
  if (d.type === 'usecase') {
    const placed = new Set((d as UcDiagram).ucPlacements.filter((x) => x.kind === 'usecase').map((x) => x.refId))
    return p.useCases
      .filter((u) => placed.has(u.id))
      .map((u) => ({
        id: u.id,
        name: `${u.code} ${u.name}`.trim(),
        gist: `actor: ${p.actors.find((a) => a.id === u.primaryActorId)?.name ?? '-'}${u.summary ? `, ${clip(one(u.summary), 40)}` : ''}`,
        body: ucToMarkdown(u, p.actors, p.useCases),
        doc: '',
        refs: u.relatedIds.map((r) => p.useCases.find((x) => x.id === r)?.name ?? '').filter(Boolean),
      }))
  }
  if (d.type === 'class') {
    const c = d as ClassDiagram
    const name = (id: string) => c.classes.find((x) => x.id === id)?.name ?? ''
    return c.classes.map((x) => ({
      id: x.id,
      name: x.name,
      gist: `${x.kind}, ${x.attributes.split('\n').filter((l) => l.trim()).length} attributes, ${x.operations.split('\n').filter((l) => l.trim()).length} operations`,
      body: [x.detail, x.attributes, x.operations].filter(Boolean).join('\n'),
      doc: doc(x.id),
      refs: c.relations.filter((r) => r.from === x.id).map((r) => name(r.to)).filter(Boolean),
    }))
  }
  return elementsOf(d).map((e) => ({ id: e.id, name: e.name, gist: '', body: '', doc: doc(e.id), refs: [] }))
}

const heading = (md: string) => one(md.split('\n').find((l) => l.trim() && !/^#+\s*$/.test(l)) ?? '').replace(/^#+\s*/, '')

// The map: one block per diagram, one line per object; the Markdown details are only marked (how long, its first heading).
export function projectIndex(p: Project, state: { rev?: number; snapshot?: string } = {}): string {
  const out = [`Project "${p.name}"${state.rev !== undefined ? ` (rev ${state.rev})` : ''}${state.snapshot ? `; newest snapshot: ${state.snapshot}` : ''}`, `${p.diagrams.length} diagrams. Read a part with read_object (diagram, object), search with search_design, read a whole diagram with read_diagram.`]
  for (const d of p.diagrams) {
    const objs = objectsOf(p, d)
    const diagramDoc = d.docs?.[DIAGRAM_DOC]
    out.push('', `## ${d.name} | ${d.type} | id ${d.id} | ${modelOf(d.type)?.summarize(d) ?? ''}${diagramDoc ? ` | doc ${diagramDoc.length} chars: ${clip(heading(diagramDoc), 50)}` : ''}`)
    for (const o of objs) {
      out.push(`- ${o.name}${o.gist ? ` — ${o.gist}` : ''}${o.refs.length ? ` -> ${[...new Set(o.refs)].join(', ')}` : ''}${o.doc ? ` | doc ${o.doc.length} chars: ${clip(heading(o.doc), 50)}` : ''}`)
    }
    if (d.notes.length) out.push(`  (${d.notes.length} memos)`)
  }
  // Objects that stand in several diagrams.
  const seen = new Map<string, string[]>()
  for (const d of p.diagrams) for (const o of objectsOf(p, d)) seen.set(o.id, [...(seen.get(o.id) ?? []), `${d.name}`])
  const shared = [...seen.entries()].filter(([, ds]) => ds.length > 1)
  if (shared.length) {
    const nameOf = (id: string) => p.diagrams.flatMap((d) => objectsOf(p, d)).find((o) => o.id === id)?.name ?? id
    out.push('', '## In several diagrams', ...shared.map(([id, ds]) => `- ${nameOf(id)}: ${ds.join(', ')}`))
  }
  return out.join('\n')
}

// The first place in `text` where `needle` (lower case) occurs, with some text around it.
const snippet = (text: string, needle: string): string => {
  const i = lowercase(text).indexOf(needle)
  if (i < 0) return ''
  const from = Math.max(0, i - 30)
  return one(`${from ? '…' : ''}${text.slice(from, i + needle.length + 50)}`)
}

export function searchDesign(p: Project, query: string, limit = 20, types?: string[]): string {
  const q = lowercase(query.trim())
  if (!q) return 'query is required'
  const hits: string[] = []
  let more = 0
  const add = (line: string) => (hits.length < limit ? hits.push(line) : more++)
  for (const d of p.diagrams) {
    if (types?.length && !types.includes(d.type)) continue
    if (lowercase(d.name).includes(q)) add(`${d.name} (diagram, ${d.type})`)
    const dd = d.docs?.[DIAGRAM_DOC]
    if (dd && lowercase(dd).includes(q)) add(`${d.name} : ${snippet(dd, q)}`)
    for (const o of objectsOf(p, d)) {
      const where = lowercase(o.name).includes(q) ? `${d.name} > ${o.name} (name${o.gist ? `: ${o.gist}` : ''})` : ''
      if (where) add(where)
      else if (lowercase(o.body).includes(q)) add(`${d.name} > ${o.name} : ${snippet(o.body, q)}`)
      if (o.doc && lowercase(o.doc).includes(q)) add(`${d.name} > ${o.name} (detail) : ${snippet(o.doc, q)}`)
    }
    for (const n of d.notes) if (n.text && lowercase(n.text).includes(q)) add(`${d.name} (memo) : ${snippet(n.text, q)}`)
  }
  if (!hits.length) return `no match for "${query}"`
  return `${hits.join('\n')}${more ? `\n… ${more} more: narrow the query` : ''}`
}

// One object: what it holds, its Markdown detail and the memos that point at it. `diagram` may be empty to look in every diagram.
export function readObject(p: Project, diagramRef: string, objectRef: string): { text: string } | { error: string } {
  const key = lowercase(objectRef.trim())
  if (!key) return { error: 'object is required (a name from project_index or search_design)' }
  const diagrams = diagramRef ? p.diagrams.filter((d) => d.id === diagramRef || d.name === diagramRef || lowercase(d.name) === lowercase(diagramRef)) : p.diagrams
  if (!diagrams.length) return { error: 'no diagram with this id or name' }
  const found = diagrams.flatMap((d) => objectsOf(p, d).map((o) => ({ d, o })))
  const hit = found.find(({ o }) => o.id === objectRef || lowercase(o.name) === key) ?? found.find(({ o }) => lowercase(o.name).includes(key))
  if (!hit) return { error: `no object named "${objectRef}"${diagramRef ? ` in "${diagrams[0].name}"` : ''}: see project_index or search_design` }
  const { d, o } = hit
  const memos = d.notes.filter((n) => n.targets.includes(o.id) && n.text).map((n) => `- ${one(n.text)}`)
  return {
    text: [`${d.name} (${d.type}) > ${o.name}`, o.gist && `(${o.gist})`, o.refs.length && `Points to: ${[...new Set(o.refs)].join(', ')}`, o.body && `\n${o.body}`, o.doc && `\nDetailed design (Markdown):\n${o.doc}`, memos.length && `\nMemos:\n${memos.join('\n')}`]
      .filter(Boolean)
      .join('\n'),
  }
}
