import { EMPTY_SEQUENCE, endKinds, isIdentifying, sequenceOfDefault } from '../diagrams/er/model'
import type { Column, Diagram, Entity, Project, Relation } from '../types'
import { API_VERSION, type PluginAction, type PluginInput, type PublicColumn, type PublicEntity, type PublicRelation, type PublicSequence } from './types'

const column = (c: Column, e: Entity): PublicColumn => {
  const fk = (e.foreignKeys ?? []).find((k) => k.columns.includes(c.id))
  const i = fk ? fk.columns.indexOf(c.id) : -1
  return {
  id: c.id,
  logicalName: c.logicalName,
  physicalName: c.physicalName,
  type: c.type,
  length: c.length,
  pk: c.pk,
  fk: c.fk,
  notNull: c.notNull,
  comment: c.comment,
  default: c.default ?? '',
  unique: !!c.unique,
  identity: !!c.identity,
  check: c.check ?? '',
  ...(fk && fk.ref.columns[i] ? { ref: { schema: fk.ref.schema, table: fk.ref.table, column: fk.ref.columns[i] } } : {}),
  }
}

const relation = (r: Relation, byId: Map<string, Entity>): PublicRelation => {
  const k = endKinds(r)
  const ref = (id: string) => ({ id, physicalName: byId.get(id)?.physicalName ?? '', logicalName: byId.get(id)?.logicalName ?? '' })
  return { id: r.id, from: ref(r.from), to: ref(r.to), type: r.type, fromKind: k.from, toKind: k.to, label: r.label }
}

export function publicEntity(project: Project, diagram: Diagram | null, e: Entity): PublicEntity {
  const byId = new Map(project.entities.map((x) => [x.id, x]))
  const relations = diagram?.type === 'er' ? diagram.relations.filter((r) => r.from === e.id || r.to === e.id).map((r) => relation(r, byId)) : []
  return {
    id: e.id,
    kind: e.kind === 'view' ? 'view' : 'table',
    schema: e.schema ?? '',
    logicalName: e.logicalName,
    physicalName: e.physicalName,
    comment: e.comment,
    columns: e.columns.map((c) => column(c, e)),
    indexes: (e.indexes ?? []).map((x) => ({ id: x.id, name: x.name, unique: x.unique, columns: x.columns.map((id) => e.columns.find((c) => c.id === id)?.physicalName ?? '') })),
    foreignKeys: (e.foreignKeys ?? []).map((k) => ({
      id: k.id,
      name: k.name,
      columns: k.columns.map((id) => e.columns.find((c) => c.id === id)?.physicalName ?? ''),
      ref: { schema: k.ref.schema, table: k.ref.table, columns: [...k.ref.columns] },
      onDelete: k.onDelete,
      onUpdate: k.onUpdate,
      identifying: isIdentifying(e, k),
    })),
    relations,
  }
}

const sequence = (e: Entity): PublicSequence => {
  const o = e.sequence ?? EMPTY_SEQUENCE
  return { id: e.id, schema: e.schema ?? '', name: e.physicalName, type: o.type, start: o.start, increment: o.increment, min: o.min, max: o.max, cache: o.cache, cycle: o.cycle, comment: e.comment, ...(o.ownedBy ? { ownedBy: { ...o.ownedBy } } : {}) }
}

// Sequences for a set of tables: the ones in the set, and those the tables draw from (nextval default) or that they own.
function usedSequences(project: Project, list: Entity[]): Entity[] {
  const all = project.entities.filter((e) => e.kind === 'sequence')
  const used = new Set(list.filter((e) => e.kind === 'sequence').map((e) => e.id))
  for (const e of list)
    for (const c of e.columns) {
      const q = sequenceOfDefault(all, c.default)
      if (q) used.add(q.id)
    }
  for (const q of all) {
    const o = q.sequence?.ownedBy
    if (o && list.some((e) => e.physicalName === o.table && (!o.schema || !e.schema || e.schema === o.schema))) used.add(q.id)
  }
  return all.filter((q) => used.has(q.id))
}

// What a plugin receives. `entityIds` are the selected tables; `diagram` / `project` actions get every table.
export function buildInput(project: Project, diagram: Diagram | null, action: PluginAction, sel: { entityIds?: string[]; columnId?: string } = {}): PluginInput {
  const byId = new Map(project.entities.map((e) => [e.id, e]))
  // A diagram-header action with scope 'project' works on the whole project and says so in input.target.
  const target = action.scope === 'project' ? 'project' : action.target
  let list: Entity[]
  if (target === 'project' || target === 'system') list = project.entities
  else if (action.target === 'diagram') list = diagram?.type === 'er' ? diagram.placements.flatMap((p) => byId.get(p.entityId) ?? []) : []
  else list = (sel.entityIds ?? []).flatMap((id) => byId.get(id) ?? [])
  // Sequences travel in `sequences`; `entities` stays tables and views, which is what plugins written before sequences expect.
  const entities = list.filter((e) => e.kind !== 'sequence').map((e) => publicEntity(project, diagram, e))
  const col = sel.columnId ? entities[0]?.columns.find((c) => c.id === sel.columnId) : undefined
  return {
    apiVersion: API_VERSION,
    action: action.id,
    target,
    project: { name: project.name },
    diagram: diagram ? { id: diagram.id, name: diagram.name, type: diagram.type } : null,
    entities,
    sequences: (target === 'project' || target === 'system' ? project.entities.filter((e) => e.kind === 'sequence') : usedSequences(project, list)).map(sequence),
    ...(entities[0] ? { entity: entities[0] } : {}),
    ...(col ? { column: col } : {}),
  }
}
