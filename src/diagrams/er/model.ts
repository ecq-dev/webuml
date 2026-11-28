import type { Cardinality, Column, EndKind, DisplayMode, ErDiagram, Entity, EntityKind, ForeignKey, Project, SequenceOptions } from '../../types'
import { tr } from '../../i18n'
import { uid } from '../../util'
import { normalizeNotes, pruneNotes } from '../../board/noteData'

// The ER diagram's data: tables, columns, keys and relations, and how they stay consistent.

export const CARDINALITY: Record<Cardinality, { label: string; plantuml: string; from: 'one' | 'many'; to: 'one' | 'many' }> = {
  '1-1': { label: tr('1 対 1'), plantuml: '||--||', from: 'one', to: 'one' },
  '1-n': { label: tr('1 対 多'), plantuml: '||--o{', from: 'one', to: 'many' },
  'n-1': { label: tr('多 対 1'), plantuml: '}o--||', from: 'many', to: 'one' },
  'n-n': { label: tr('多 対 多'), plantuml: '}o--o{', from: 'many', to: 'many' },
}

export const END_KINDS: { kind: EndKind; label: string; hint: string }[] = [
  { kind: 'one', label: '1', hint: tr('必ず1つ') },
  { kind: 'zero-one', label: tr('0か1'), hint: tr('なしか1つ') },
  { kind: 'one-many', label: tr('1以上'), hint: tr('必ず1つ以上') },
  { kind: 'many', label: tr('0以上'), hint: tr('なしか複数') },
]

// PlantUML crow's-foot symbols, as written on the left / right end of the line.
export const END_PLANTUML: Record<EndKind, { left: string; right: string }> = {
  one: { left: '||', right: '||' },
  'zero-one': { left: '|o', right: 'o|' },
  'one-many': { left: '}|', right: '|{' },
  many: { left: '}o', right: 'o{' },
}

export const endKinds = (r: { type: Cardinality; fromKind?: EndKind; toKind?: EndKind }): { from: EndKind; to: EndKind } => ({
  from: r.fromKind ?? (CARDINALITY[r.type].from === 'one' ? 'one' : 'many'),
  to: r.toKind ?? (CARDINALITY[r.type].to === 'one' ? 'one' : 'many'),
})

const single = (k: EndKind) => (k === 'one' || k === 'zero-one' ? '1' : 'n')

// Sets both ends and keeps the coarse `type` in step.
export const withEnds = <R extends { type: Cardinality }>(r: R, from: EndKind, to: EndKind): R => ({
  ...r,
  type: `${single(from)}-${single(to)}` as Cardinality,
  fromKind: from,
  toKind: to,
})

export const TYPE_GROUPS: { label: string; types: string[] }[] = [
  { label: tr('文字列'), types: ['CHAR', 'VARCHAR', 'TEXT', 'MEDIUMTEXT', 'LONGTEXT'] },
  { label: tr('数値'), types: ['SMALLINT', 'INT', 'BIGINT', 'DECIMAL', 'NUMERIC', 'FLOAT', 'DOUBLE'] },
  { label: tr('日付・時刻'), types: ['DATE', 'TIME', 'DATETIME', 'TIMESTAMP'] },
  { label: tr('その他'), types: ['BOOLEAN', 'BLOB', 'VARBINARY', 'JSON', 'UUID', 'TIMESTAMPTZ', 'JSONB', 'BYTEA', 'INTERVAL'] },
]

// Types whose length / precision is meaningful, with the value filled in when chosen.
export const LENGTH_TYPES: Record<string, { initial: string; hint: string }> = {
  CHAR: { initial: '1', hint: tr('桁数') },
  VARCHAR: { initial: '255', hint: tr('桁数') },
  VARBINARY: { initial: '255', hint: tr('桁数') },
  DECIMAL: { initial: '10,2', hint: tr('全体,小数') },
  NUMERIC: { initial: '10,2', hint: tr('全体,小数') },
}

export const typeLabel = (c: Pick<Column, 'type' | 'length'>) => (c.length ? `${c.type}(${c.length})` : c.type)

// "VARCHAR(255)" -> { type: 'VARCHAR', length: '255' }; anything unrecognised is kept as the type.
export function splitType(raw: string): { type: string; length: string } {
  const m = /^\s*([A-Za-z][A-Za-z ]*?)\s*(?:\(\s*([\d\s,]+?)\s*\))?\s*$/.exec(raw)
  return m ? { type: m[1].toUpperCase(), length: (m[2] ?? '').replace(/\s/g, '') } : { type: raw, length: '' }
}

export function names(logical: string, physical: string, mode: DisplayMode) {
  if (mode === 'physical') return { main: physical || logical, sub: '' }
  if (mode === 'logical') return { main: logical || physical, sub: '' }
  const main = logical || physical
  return { main, sub: logical && physical ? physical : '' }
}

export const newColumn = (p: Partial<Column> = {}): Column => ({
  id: uid(),
  logicalName: '',
  physicalName: '',
  type: 'VARCHAR',
  length: '255',
  pk: false,
  fk: false,
  notNull: false,
  comment: '',
  ...p,
  ...(p.type !== undefined && p.length === undefined ? splitType(p.type) : {}),
})

// Older files kept a single foreign key target on the column; it is now a key of the table.
function legacyKeys(e: Entity): Entity {
  const withRef = e.columns.filter((c) => (c as Column & { ref?: { schema: string; table: string; column: string } }).ref)
  if (!withRef.length) return e
  const keys = [...(e.foreignKeys ?? [])]
  for (const c of withRef) {
    const { ref, ...rest } = c as Column & { ref: { schema: string; table: string; column: string } }
    void rest
    keys.push(newForeignKey({ columns: [c.id], ref: { schema: ref.schema, table: ref.table, columns: [ref.column] } }))
  }
  const had = new Set(withRef.map((c) => c.id))
  return {
    ...e,
    foreignKeys: keys,
    columns: e.columns.map((c) => {
      const { ref: _ref, ...rest } = c as Column & { ref?: unknown }
      return (had.has(c.id) ? { ...rest, fk: true } : rest) as Column
    }),
  }
}

// Older files stored "VARCHAR(255)" in `type` and had no `length`.
const normalizeColumn = (c: Column): Column => (typeof c.length === 'string' ? c : { ...c, ...splitType(c.type ?? '') })

export const newEntity = (kind: EntityKind, n: number): Entity => ({
  id: uid(),
  kind,
  logicalName: kind === 'view' ? tr('ビュー{n}', { n }) : kind === 'sequence' ? tr('シーケンス{n}', { n }) : tr('テーブル{n}', { n }),
  physicalName: kind === 'view' ? `view_${n}` : kind === 'sequence' ? `seq_${n}` : `table_${n}`,
  categoryId: null,
  comment: '',
  columns: kind === 'sequence' ? [] : [newColumn({ logicalName: 'ID', physicalName: 'id', type: 'BIGINT', pk: kind === 'table', notNull: true })],
  ...(kind === 'sequence' ? { sequence: { ...EMPTY_SEQUENCE } } : {}),
})

// Removes entities from the project together with their placements, relations and memos in every ER diagram.
export const removeEntities = (p: Project, ids: Set<string>): Project => ({
  ...p,
  // Keys that pointed at a removed table go with it.
  entities: p.entities
    .filter((e) => !ids.has(e.id))
    .map((e) => {
      const gone = (e.foreignKeys ?? []).filter((k) => k.ref.entityId && ids.has(k.ref.entityId))
      if (!gone.length) return e
      const rest = (e.foreignKeys ?? []).filter((k) => !gone.includes(k))
      const still = new Set(rest.flatMap((k) => k.columns))
      const was = new Set(gone.flatMap((k) => k.columns))
      return { ...e, foreignKeys: rest, columns: e.columns.map((c) => (was.has(c.id) && !still.has(c.id) && c.fk ? { ...c, fk: false } : c)) }
    }),
  diagrams: p.diagrams.map((d) =>
    d.type !== 'er'
      ? d
      : {
          ...d,
          placements: d.placements.filter((x) => !ids.has(x.entityId)),
          relations: d.relations.filter((r) => !ids.has(r.from) && !ids.has(r.to)),
          notes: pruneNotes(d.notes, ids),
        },
  ),
})

// Drops a column together with the keys and indexes that used it (an index just loses the column).
export function withoutColumn(e: Entity, columnId: string): Entity {
  const fks = (e.foreignKeys ?? []).filter((k) => !k.columns.includes(columnId))
  const inKey = new Set(fks.flatMap((k) => k.columns))
  const idx = (e.indexes ?? []).map((x) => ({ ...x, columns: x.columns.filter((c) => c !== columnId) })).filter((x) => x.columns.length)
  return {
    ...e,
    columns: e.columns
      .filter((c) => c.id !== columnId)
      .map((c) => (c.fk && (e.foreignKeys ?? []).some((k) => k.columns.includes(columnId) && k.columns.includes(c.id)) && !inKey.has(c.id) ? { ...c, fk: false } : c)),
    ...(e.foreignKeys ? { foreignKeys: fks } : {}),
    ...(e.indexes ? { indexes: idx } : {}),
  }
}

export function cloneEntity(e: Entity): Entity {
  const columns = e.columns.map((c) => ({ ...c, id: uid() }))
  const newId = new Map(e.columns.map((c, i) => [c.id, columns[i].id]))
  return {
    ...e,
    id: uid(),
    logicalName: e.logicalName ? tr('{logicalName}のコピー', { logicalName: e.logicalName }) : '',
    physicalName: e.physicalName ? `${e.physicalName}_copy` : '',
    columns,
    ...(e.foreignKeys ? { foreignKeys: e.foreignKeys.map((k) => ({ ...k, id: uid(), columns: k.columns.map((c) => newId.get(c) ?? c) })) } : {}),
    ...(e.indexes ? { indexes: e.indexes.map((x) => ({ ...x, id: uid(), columns: x.columns.map((c) => newId.get(c) ?? c) })) } : {}),
  }
}

export const newErDiagram = (name: string): ErDiagram => ({ id: uid(), type: 'er', name, placements: [], relations: [], notes: [] })

export function freeSpot(d: ErDiagram, x: number, y: number) {
  const near = (px: number, py: number) => d.placements.some((p) => Math.abs(p.x - px) < 24 && Math.abs(p.y - py) < 24)
  while (near(x, y)) {
    x += 24
    y += 24
  }
  return { x, y }
}

// ---------- foreign keys ----------

const low = (s: string | undefined) => (s ?? '').toLowerCase()

export const newForeignKey = (p: Partial<ForeignKey> & Pick<ForeignKey, 'columns' | 'ref'>): ForeignKey => ({ id: uid(), name: '', onDelete: '', onUpdate: '', ...p })

// A foreign key whose columns are all part of the child's primary key is an identifying relationship.
export const isIdentifying = (child: Entity, fk: ForeignKey) => fk.columns.length > 0 && fk.columns.every((id) => child.columns.find((c) => c.id === id)?.pk)

// Parent table of a key: by entity id when known, else by database name (same schema first).
export function resolveParent(entities: Entity[], fk: ForeignKey): Entity | undefined {
  const byId = fk.ref.entityId ? entities.find((e) => e.id === fk.ref.entityId) : undefined
  if (byId) return byId
  const same = entities.filter((e) => low(e.physicalName) === low(fk.ref.table))
  return same.find((e) => low(e.schema) === low(fk.ref.schema)) ?? same.find((e) => e.schema === undefined) ?? (same.length === 1 ? same[0] : undefined)
}

const sameList = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

// Brings a key's parent reference up to date with the parent table (renames) and links it by id.
function refreshRef(entities: Entity[], fk: ForeignKey): ForeignKey {
  const parent = resolveParent(entities, fk)
  if (!parent) return fk
  const ids = fk.ref.columnIds?.length === fk.ref.columns.length ? fk.ref.columnIds : fk.ref.columns.map((n) => parent.columns.find((c) => low(c.physicalName) === low(n))?.id ?? '')
  const names = fk.ref.columns.map((n, i) => parent.columns.find((c) => c.id === ids[i])?.physicalName ?? n)
  const schema = parent.schema ?? fk.ref.schema
  const table = parent.physicalName
  const cleanIds = ids.every(Boolean) ? ids : undefined
  if (
    fk.ref.entityId === parent.id &&
    fk.ref.schema === schema &&
    fk.ref.table === table &&
    sameList(fk.ref.columns, names) &&
    (cleanIds ? fk.ref.columnIds && sameList(fk.ref.columnIds, cleanIds) : !fk.ref.columnIds)
  )
    return fk
  return { ...fk, ref: { entityId: parent.id, schema, table, columns: names, ...(cleanIds ? { columnIds: cleanIds } : {}) } }
}

// Which relation ends a foreign key draws: the parent side is "one" when the key columns cannot be NULL;
// the child side is "many" unless the key columns are exactly the child's primary key (one-to-one).
function endsOf(child: Entity, fk: ForeignKey): { from: EndKind; to: EndKind } {
  const cols = fk.columns.map((id) => child.columns.find((c) => c.id === id))
  const required = cols.every((c) => c && (c.notNull || c.pk))
  const pk = child.columns.filter((c) => c.pk).map((c) => c.id)
  const oneToOne = pk.length > 0 && pk.length === fk.columns.length && fk.columns.every((id) => pk.includes(id))
  return { from: required ? 'one' : 'zero-one', to: oneToOne ? 'zero-one' : 'many' }
}

// Keeps keys and the lines that draw them consistent. Returns the same object when nothing needs to change.
export function syncKeys(p: Project): Project {
  let changed = false
  const entities = p.entities.map((e) => {
    if (!e.foreignKeys?.length) return e
    let any = false
    const fks = e.foreignKeys.map((fk) => {
      const next = refreshRef(p.entities, fk)
      if (next !== fk) any = true
      return next
    })
    if (!any) return e
    changed = true
    return { ...e, foreignKeys: fks }
  })
  const byId = new Map(entities.map((e) => [e.id, e]))
  const diagrams = p.diagrams.map((d) => {
    if (d.type !== 'er') return d
    const placed = new Set(d.placements.map((x) => x.entityId))
    const wanted: { fk: ForeignKey; child: Entity; parent: Entity }[] = []
    for (const e of entities) {
      if (!placed.has(e.id)) continue
      for (const fk of e.foreignKeys ?? []) {
        const parent = fk.ref.entityId ? byId.get(fk.ref.entityId) : undefined
        if (parent && parent.id !== e.id && placed.has(parent.id)) wanted.push({ fk, child: e, parent })
      }
    }
    // Lines of keys that no longer exist go away; entities leaving the diagram already took theirs.
    const allFks = new Set(entities.flatMap((e) => (e.foreignKeys ?? []).map((f) => f.id)))
    let relations = d.relations.filter((r) => !r.fkId || allFks.has(r.fkId))
    let rel = relations.length !== d.relations.length
    for (const { fk, child, parent } of wanted) {
      const has = relations.find((r) => r.fkId === fk.id)
      if (has) continue
      // A hand-drawn line between the same two tables becomes the key's line.
      const manual = relations.find((r) => !r.fkId && ((r.from === parent.id && r.to === child.id) || (r.from === child.id && r.to === parent.id)))
      if (manual) {
        relations = relations.map((r) => (r === manual ? { ...r, fkId: fk.id } : r))
      } else {
        const k = endsOf(child, fk)
        relations = [...relations, withEnds({ id: uid(), from: parent.id, to: child.id, type: '1-n' as const, label: '', fkId: fk.id }, k.from, k.to)]
      }
      rel = true
    }
    if (!rel) return d
    changed = true
    return { ...d, relations }
  })
  return changed ? { ...p, entities, diagrams } : p
}

// Replaces (or adds) one foreign key of a table and marks its columns as FK.
export const putForeignKey = (p: Project, entityId: string, fk: ForeignKey, newColumns: Column[] = []): Project => ({
  ...p,
  entities: p.entities.map((e) => {
    if (e.id !== entityId) return e
    const keys = e.foreignKeys ?? []
    const list = keys.some((k) => k.id === fk.id) ? keys.map((k) => (k.id === fk.id ? fk : k)) : [...keys, fk]
    const cols = [...e.columns, ...newColumns]
    const inKey = new Set(list.flatMap((k) => k.columns))
    const old = keys.find((k) => k.id === fk.id)
    // Columns that left this key stop being FK unless another key still uses them.
    return { ...e, foreignKeys: list, columns: cols.map((c) => (inKey.has(c.id) ? (c.fk ? c : { ...c, fk: true }) : old?.columns.includes(c.id) && c.fk ? { ...c, fk: false } : c)) }
  }),
})

export const removeForeignKeys = (p: Project, ids: Set<string>): Project => ({
  ...p,
  entities: p.entities.map((e) => {
    const gone = (e.foreignKeys ?? []).filter((k) => ids.has(k.id))
    if (!gone.length) return e
    const rest = (e.foreignKeys ?? []).filter((k) => !ids.has(k.id))
    const still = new Set(rest.flatMap((k) => k.columns))
    const was = new Set(gone.flatMap((k) => k.columns))
    return { ...e, foreignKeys: rest, columns: e.columns.map((c) => (was.has(c.id) && !still.has(c.id) && c.fk ? { ...c, fk: false } : c)) }
  }),
})

// The sequence entity a nextval('schema.name'::regclass) default points at, if the project has it.
export function sequenceOfDefault(entities: Entity[], text: string | undefined): Entity | undefined {
  const m = /^nextval\(\s*'((?:[^']|'')*)'/i.exec(text ?? '')
  if (!m) return undefined
  const parts = m[1]
    .replace(/''/g, "'")
    .split('.')
    .map((x) => x.replace(/^"|"$/g, ''))
  const name = parts[parts.length - 1].toLowerCase()
  const schema = parts.length > 1 ? parts[parts.length - 2].toLowerCase() : ''
  return entities.find((q) => q.kind === 'sequence' && q.physicalName.toLowerCase() === name && (!schema || !q.schema || q.schema.toLowerCase() === schema))
}

// The default text that makes a column draw from the sequence.
export const nextvalOf = (q: Entity) => `nextval('${(q.schema ? `${q.schema}.` : '') + q.physicalName}'::regclass)`

export const EMPTY_SEQUENCE: SequenceOptions = { type: '', start: '', increment: '', min: '', max: '', cache: '', cycle: false }

export const KIND_LABEL: Record<EntityKind, string> = { table: 'TABLE', view: 'VIEW', sequence: 'SEQ' }

// Fills in what a stored ER diagram lacks (older files).
export const normalizeErDiagram = (raw: Record<string, any>, base: { id: string; name: string }): ErDiagram => ({
  ...base,
  type: 'er',
  placements: raw.placements ?? [],
  relations: raw.relations ?? [],
  notes: normalizeNotes(raw.notes),
})

// The tables (entities) belong to the whole project; opening a file brings their columns and keys up to date.
export const normalizeErProject = (p: Project): Project => syncKeys({ ...p, entities: p.entities.map((e) => legacyKeys({ ...e, columns: e.columns.map(normalizeColumn) })) })
