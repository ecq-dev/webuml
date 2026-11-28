import { EMPTY_SEQUENCE, newColumn, newForeignKey, removeEntities } from '../diagrams/er/model'
import { uid } from '../util'
import type { Column, Entity, FkAction, ForeignKey, Project, SequenceOptions, TableIndex } from '../types'
import type { ImportColumn as PgColumn, ImportTable as PgTable } from '../plugins/types'
import { tr } from '../i18n'

type PgDump = { tables: PgTable[]; schemas: string[] }
const tableKey = (schema: string, name: string, kind = 'table') => `${kind === 'sequence' ? 'seq:' : ''}${schema}.${name}`

export type Status = 'new' | 'changed' | 'removed' | 'same'
export type Choice = 'apply' | 'skip' | 'copy'

export interface ColumnChange {
  kind: 'add' | 'remove' | 'change'
  name: string
  // For 'change': human readable "before -> after" per field.
  details: string[]
}

export interface TableDiff {
  key: string // schema.name of the incoming table (or of the existing entity when removed)
  status: Status
  incoming?: PgTable
  entity?: Entity
  changes: ColumnChange[]
  kindChanged: boolean
  usedIn: number // ER diagrams that place the existing entity
}

export interface ApplyOptions {
  // Use the database comment as the logical name (first line) when the logical name is empty.
  commentAsLogical: boolean
}

const norm = (s: string) => s.toLowerCase()
const typeText = (type: string, length: string) => (length ? `${type}(${length})` : type)

function describe(old: Column, next: PgColumn): string[] {
  const out: string[] = []
  if (next.type && (old.type.toUpperCase() !== next.type.toUpperCase() || old.length !== next.length)) out.push(tr('型 {n} → {n2}', { n: typeText(old.type, old.length) || tr('(なし)'), n2: typeText(next.type, next.length) }))
  if (old.notNull !== next.notNull && next.type) out.push(`NOT NULL ${old.notNull ? tr('あり') : tr('なし')} → ${next.notNull ? tr('あり') : tr('なし')}`)
  if (old.pk !== next.pk) out.push(`PK ${old.pk ? tr('あり') : tr('なし')} → ${next.pk ? tr('あり') : tr('なし')}`)
  if (next.type && (old.default ?? '') !== (next.default ?? '')) out.push(tr('デフォルト {n} → {n2}', { n: old.default || tr('なし'), n2: next.default || tr('なし') }))
  if (next.type && !!old.unique !== !!next.unique) out.push(`UNIQUE ${old.unique ? tr('あり') : tr('なし')} → ${next.unique ? tr('あり') : tr('なし')}`)
  if (next.type && !!old.identity !== !!next.identity) out.push(tr('自動採番 {n} → {n2}', { n: old.identity ? tr('あり') : tr('なし'), n2: next.identity ? tr('あり') : tr('なし') }))
  if (next.type && (old.check ?? '') !== (next.check ?? '')) out.push(`CHECK ${old.check || tr('なし')} → ${next.check || tr('なし')}`)
  return out
}

// Finds the existing entity for an incoming table: same schema first, then a hand-made one with no schema.
function match(entities: Entity[], t: PgTable, taken: Set<string>): Entity | undefined {
  const free = entities.filter((e) => !taken.has(e.id) && (e.kind === 'sequence') === (t.kind === 'sequence') && norm(e.physicalName) === norm(t.name))
  return free.find((e) => e.schema === t.schema) ?? free.find((e) => e.schema === undefined)
}

const SEQ_FIELDS: [keyof SequenceOptions, string][] = [
  ['type', tr('型')],
  ['start', tr('開始値')],
  ['increment', tr('増分')],
  ['min', tr('最小値')],
  ['max', tr('最大値')],
  ['cache', tr('キャッシュ')],
]
const ownedText = (o?: { table: string; column: string }) => (o ? `${o.table}.${o.column}` : tr('なし'))

// What differs between a sequence entity and the incoming one.
function seqDetails(old: SequenceOptions | undefined, next: SequenceOptions): string[] {
  const o = old ?? { type: '', start: '', increment: '', min: '', max: '', cache: '', cycle: false }
  const out: string[] = []
  for (const [f, label] of SEQ_FIELDS) if ((o[f] as string) !== (next[f] as string)) out.push(`${label} ${o[f] || tr('既定')} → ${next[f] || tr('既定')}`)
  if (!!o.cycle !== !!next.cycle) out.push(`CYCLE ${o.cycle ? tr('あり') : tr('なし')} → ${next.cycle ? tr('あり') : tr('なし')}`)
  if (ownedText(o.ownedBy) !== ownedText(next.ownedBy)) out.push(tr('所有カラム {n} → {n2}', { n: ownedText(o.ownedBy), n2: ownedText(next.ownedBy) }))
  return out
}

const fkSig = (cols: string[], ref: { schema: string; table: string; columns: string[] }, onDelete: string, onUpdate: string) =>
  `(${cols.map(norm).join(',')})→${norm(ref.schema)}.${norm(ref.table)}(${ref.columns.map(norm).join(',')}) D:${onDelete} U:${onUpdate}`
const fkText = (cols: string[], ref: { schema: string; table: string; columns: string[] }, onDelete: string, onUpdate: string) =>
  `(${cols.join(', ')}) → ${ref.schema ? `${ref.schema}.` : ''}${ref.table}(${ref.columns.join(', ')})${onDelete ? ` ON DELETE ${onDelete}` : ''}${onUpdate ? ` ON UPDATE ${onUpdate}` : ''}`
const ixSig = (cols: string[], unique: boolean) => `${unique ? 'U' : 'I'}(${cols.map(norm).join(',')})`
const ixText = (cols: string[], unique: boolean) => `${unique ? 'UNIQUE ' : ''}(${cols.join(', ')})`
const entityIxs = (e: Entity) =>
  (e.indexes ?? []).map((x) => {
    const cols = x.columns.map((id) => e.columns.find((c) => c.id === id)?.physicalName ?? '')
    return { x, sig: ixSig(cols, x.unique), text: ixText(cols, x.unique) }
  })
const incomingIxs = (t: PgTable) => (t.indexes ?? []).map((x) => ({ x, sig: ixSig(x.columns, x.unique), text: ixText(x.columns, x.unique) }))
const entityFks = (e: Entity) =>
  (e.foreignKeys ?? []).map((k) => {
    const cols = k.columns.map((id) => e.columns.find((c) => c.id === id)?.physicalName ?? '')
    return { k, sig: fkSig(cols, k.ref, k.onDelete, k.onUpdate), text: fkText(cols, k.ref, k.onDelete, k.onUpdate) }
  })
const incomingFks = (t: PgTable) => (t.foreignKeys ?? []).map((k) => ({ k, sig: fkSig(k.columns, k.ref, k.onDelete, k.onUpdate), text: fkText(k.columns, k.ref, k.onDelete, k.onUpdate) }))

export function diffTables(project: Project, dump: PgDump): TableDiff[] {
  const incoming = dump.tables
  const used = (id: string) => project.diagrams.filter((d) => d.type === 'er' && d.placements.some((p) => p.entityId === id)).length
  const taken = new Set<string>()
  const out: TableDiff[] = []
  for (const t of incoming) {
    const entity = match(project.entities, t, taken)
    const key = tableKey(t.schema, t.name, t.kind)
    if (!entity) {
      out.push({ key, status: 'new', incoming: t, changes: [], kindChanged: false, usedIn: 0 })
      continue
    }
    taken.add(entity.id)
    const changes: ColumnChange[] = []
    const old = new Map(entity.columns.map((c) => [norm(c.physicalName), c]))
    const seen = new Set<string>()
    for (const c of t.columns) {
      const o = old.get(norm(c.name))
      seen.add(norm(c.name))
      if (!o) changes.push({ kind: 'add', name: c.name, details: [typeText(c.type, c.length)] })
      else {
        const details = describe(o, c)
        if (details.length) changes.push({ kind: 'change', name: c.name, details })
      }
    }
    // A view's columns are not in the dump, so nothing is "removed" from it.
    if (t.kind === 'table') for (const c of entity.columns) if (!seen.has(norm(c.physicalName))) changes.push({ kind: 'remove', name: c.physicalName, details: [] })
    if (t.kind === 'table') {
      const have = entityFks(entity)
      const want = incomingFks(t)
      for (const w of want) if (!have.some((h) => h.sig === w.sig)) changes.push({ kind: 'add', name: 'FK', details: [w.text] })
      for (const h of have) if (!want.some((w) => w.sig === h.sig)) changes.push({ kind: 'remove', name: 'FK', details: [h.text] })
      const haveIx = entityIxs(entity)
      const wantIx = incomingIxs(t)
      for (const w of wantIx) if (!haveIx.some((h) => h.sig === w.sig)) changes.push({ kind: 'add', name: tr('インデックス'), details: [w.text] })
      for (const h of haveIx) if (!wantIx.some((w) => w.sig === h.sig)) changes.push({ kind: 'remove', name: tr('インデックス'), details: [h.text] })
    }
    if (t.kind === 'sequence' && t.sequence) {
      const d = seqDetails(entity.sequence, t.sequence)
      if (d.length) changes.push({ kind: 'change', name: tr('シーケンス'), details: d })
    }
    const kindChanged = entity.kind !== t.kind
    out.push({ key, status: changes.length || kindChanged ? 'changed' : 'same', incoming: t, entity, changes, kindChanged, usedIn: used(entity.id) })
  }
  // Imported tables that vanished from the dump (only for schemas the dump covers).
  const schemas = new Set(dump.schemas)
  for (const e of project.entities) {
    if (taken.has(e.id) || e.schema === undefined || !schemas.has(e.schema)) continue
    out.push({ key: tableKey(e.schema, e.physicalName, e.kind), status: 'removed', entity: e, changes: [], kindChanged: false, usedIn: used(e.id) })
  }
  return out
}

// Before / after of one changed table, lined up row by row for a side-by-side view.
export interface CompareRow {
  name: string
  left?: string[] // attribute tokens of the current side; undefined: the row does not exist there
  right?: string[]
  state: 'same' | 'add' | 'remove' | 'change'
}
export interface CompareSection {
  title: string
  rows: CompareRow[]
}

type Attrs = { type: string; length: string; notNull: boolean; pk: boolean; default?: string; unique?: boolean; identity?: boolean; check?: string }
const attrTokens = (c: Attrs): string[] =>
  [typeText(c.type, c.length), c.notNull && 'NOT NULL', c.pk && 'PK', c.identity && 'IDENTITY', c.unique && 'UNIQUE', c.default && `DEFAULT ${c.default}`, c.check && `CHECK ${c.check}`].filter(Boolean) as string[]

const rowState = (l?: string[], r?: string[]): CompareRow['state'] => (!l ? 'add' : !r ? 'remove' : l.join('\n') === r.join('\n') ? 'same' : 'change')

// Rows follow the new order; columns only in the old table sit right after their old neighbour.
function pair(oldKeys: string[], newKeys: string[]): string[] {
  const out = [...newKeys]
  const inNew = new Set(newKeys)
  oldKeys.forEach((k, i) => {
    if (inNew.has(k)) return
    let at = 0
    for (let j = i - 1; j >= 0; j--) {
      const idx = out.indexOf(oldKeys[j])
      if (idx >= 0) {
        at = idx + 1
        break
      }
    }
    out.splice(at, 0, k)
  })
  return out
}

export function compareTable(d: TableDiff): CompareSection[] {
  const e = d.entity
  const t = d.incoming
  if (!e || !t) return []
  const sections: CompareSection[] = []
  const meta: CompareRow[] = []
  if (d.kindChanged) meta.push({ name: tr('種類'), left: [e.kind.toUpperCase()], right: [t.kind.toUpperCase()], state: 'change' })
  if (meta.length) sections.push({ title: tr('全般'), rows: meta })

  if (t.kind === 'sequence') {
    const o = e.sequence ?? { ...EMPTY_SEQUENCE }
    const n = { ...EMPTY_SEQUENCE, ...t.sequence }
    const rows: CompareRow[] = []
    for (const [f, label] of SEQ_FIELDS) rows.push({ name: label, left: [(o[f] as string) || tr('既定')], right: [(n[f] as string) || tr('既定')], state: rowState([(o[f] as string) || tr('既定')], [(n[f] as string) || tr('既定')]) })
    rows.push({ name: 'CYCLE', left: [o.cycle ? tr('あり') : tr('なし')], right: [n.cycle ? tr('あり') : tr('なし')], state: !!o.cycle === !!n.cycle ? 'same' : 'change' })
    rows.push({ name: tr('所有カラム'), left: [ownedText(o.ownedBy)], right: [ownedText(n.ownedBy)], state: ownedText(o.ownedBy) === ownedText(n.ownedBy) ? 'same' : 'change' })
    sections.push({ title: tr('シーケンス'), rows })
    return sections
  }

  const oldCols = new Map(e.columns.map((c) => [norm(c.physicalName), c]))
  const newCols = new Map(t.columns.map((c) => [norm(c.name), c]))
  const keys = t.kind === 'view' && !t.columns.length ? e.columns.map((c) => norm(c.physicalName)) : pair(e.columns.map((c) => norm(c.physicalName)), t.columns.map((c) => norm(c.name)))
  const cols: CompareRow[] = keys.map((k) => {
    const o = oldCols.get(k)
    const n = newCols.get(k)
    const left = o && attrTokens(o)
    // A view's column the dump does not describe stays as it is.
    const right = n ? (n.type ? attrTokens(n) : left) : t.kind === 'view' && !t.columns.length ? left : undefined
    return { name: o?.physicalName ?? n!.name, left, right, state: rowState(left, right) }
  })
  sections.push({ title: tr('カラム'), rows: cols })

  if (t.kind === 'table') {
    const keyed = (title: string, have: { sig: string; text: string }[], want: { sig: string; text: string }[]) => {
      const all = pair(have.map((h) => h.sig), want.map((w) => w.sig))
      const rows: CompareRow[] = all.map((sig) => {
        const h = have.find((x) => x.sig === sig)
        const w = want.find((x) => x.sig === sig)
        return { name: '', left: h && [h.text], right: w && [w.text], state: rowState(h && [h.text], w && [w.text]) }
      })
      if (rows.length) sections.push({ title, rows })
    }
    keyed(tr('外部キー'), entityFks(e), incomingFks(t))
    keyed(tr('インデックス'), entityIxs(e), incomingIxs(t))
  }
  return sections
}

export const defaultChoice = (s: Status): Choice => (s === 'new' || s === 'changed' ? 'apply' : 'skip')

// "first line" / "the rest" of a database comment when it is used as the logical name.
const split = (comment: string, asLogical: boolean) => {
  if (!asLogical || !comment) return { logical: '', comment }
  const [first, ...rest] = comment.split('\n')
  return { logical: first.trim(), comment: rest.join('\n').trim() }
}

const toColumn = (c: PgColumn, opts: ApplyOptions, existing?: Column): Column => {
  const s = split(c.comment, opts.commentAsLogical)
  return {
    ...(existing ?? newColumn({ logicalName: s.logical, comment: s.comment })),
    physicalName: existing?.physicalName ?? c.name,
    type: c.type || existing?.type || '',
    length: c.type ? c.length : (existing?.length ?? ''),
    notNull: c.type ? c.notNull : (existing?.notNull ?? false),
    pk: c.pk,
    // A column the dump does not describe (view) keeps what the user set.
    default: c.type ? c.default || undefined : existing?.default,
    unique: c.type ? c.unique || undefined : existing?.unique,
    identity: c.type ? c.identity || undefined : existing?.identity,
    check: c.type ? c.check || undefined : existing?.check,
    // The database comment only fills what the user has left empty.
    logicalName: existing?.logicalName || s.logical,
    comment: existing?.comment || s.comment,
  }
}

function newEntityFrom(t: PgTable, opts: ApplyOptions, nameSuffix = ''): Entity {
  const s = split(t.comment, opts.commentAsLogical)
  return {
    id: uid(),
    kind: t.kind,
    logicalName: s.logical,
    physicalName: `${t.name}${nameSuffix}`,
    schema: t.schema,
    categoryId: null,
    comment: s.comment,
    columns: t.columns.map((c) => toColumn(c, opts)),
    ...(t.kind === 'sequence' ? { sequence: { ...EMPTY_SEQUENCE, ...t.sequence } } : {}),
  }
}

// Brings the table's foreign keys in line with the dump: a key that did not change keeps its id (and so its line).
function withKeys(e: Entity, t: PgTable, old: Entity | undefined): Entity {
  if (t.kind === 'sequence' || (t.kind === 'view' && !t.columns.length)) return e
  const have = old ? entityFks(old) : []
  const id = (n: string) => e.columns.find((c) => norm(c.physicalName) === norm(n))?.id
  const keys: ForeignKey[] = []
  for (const w of incomingFks(t)) {
    const cols = w.k.columns.map(id)
    if (cols.some((x) => !x)) continue
    const same = have.find((h) => h.sig === w.sig)
    keys.push(same ? same.k : newForeignKey({ name: w.k.name, columns: cols as string[], ref: { ...w.k.ref, columns: [...w.k.ref.columns] }, onDelete: w.k.onDelete as FkAction, onUpdate: w.k.onUpdate as FkAction }))
  }
  const haveIx = old ? entityIxs(old) : []
  const indexes: TableIndex[] = []
  for (const w of incomingIxs(t)) {
    const cols = w.x.columns.map(id)
    if (cols.some((x) => !x)) continue
    const same = haveIx.find((h) => h.sig === w.sig)
    indexes.push(same ? same.x : { id: uid(), name: w.x.name, unique: w.x.unique, columns: cols as string[] })
  }
  const inKey = new Set(keys.flatMap((k) => k.columns))
  return { ...e, indexes, foreignKeys: keys, columns: e.columns.map((c) => (c.fk === inKey.has(c.id) ? c : { ...c, fk: inKey.has(c.id) })) }
}

function updateEntity(e: Entity, t: PgTable, opts: ApplyOptions): Entity {
  if (t.kind === 'sequence') return { ...e, schema: t.schema, comment: e.comment || split(t.comment, opts.commentAsLogical).comment, sequence: { ...EMPTY_SEQUENCE, ...t.sequence } }
  const byName = new Map(t.columns.map((c) => [norm(c.name), c]))
  // Keep the user's order for columns that still exist; a view has no column list in the dump, so it is left alone.
  let cols: Column[] =
    t.kind === 'view' && t.columns.length === 0
      ? e.columns
      : e.columns.filter((c) => byName.has(norm(c.physicalName))).map((c) => toColumn(byName.get(norm(c.physicalName))!, opts, c))
  if (t.kind === 'table' || t.columns.length) {
    let anchor = -1
    for (const c of t.columns) {
      const at = cols.findIndex((x) => norm(x.physicalName) === norm(c.name))
      if (at >= 0) anchor = at
      else {
        cols = [...cols.slice(0, anchor + 1), toColumn(c, opts), ...cols.slice(anchor + 1)]
        anchor++
      }
    }
  }
  const s = split(t.comment, opts.commentAsLogical)
  return { ...e, kind: t.kind, schema: t.schema, logicalName: e.logicalName || s.logical, comment: e.comment || s.comment, columns: cols }
}

export function applyDiff(project: Project, diffs: TableDiff[], choices: Record<string, Choice>, opts: ApplyOptions): Project {
  let p = project
  const added: Entity[] = []
  const updated = new Map<string, Entity>()
  const dropped = new Set<string>()
  for (const d of diffs) {
    const choice = choices[d.key] ?? defaultChoice(d.status)
    if (choice === 'skip') continue
    if (d.status === 'removed') {
      if (d.entity) dropped.add(d.entity.id)
    } else if (choice === 'copy') {
      if (d.incoming) added.push(withKeys(newEntityFrom(d.incoming, opts, d.status === 'new' ? '' : '_copy'), d.incoming, undefined))
    } else if (d.status === 'new') {
      if (d.incoming) added.push(withKeys(newEntityFrom(d.incoming, opts), d.incoming, undefined))
    } else if (d.entity && d.incoming) {
      // "same" tables only gain the schema so the next import matches them exactly.
      updated.set(d.entity.id, withKeys(updateEntity(d.entity, d.incoming, opts), d.incoming, d.entity))
    }
  }
  p = { ...p, entities: [...p.entities.map((e) => updated.get(e.id) ?? e), ...added] }
  return dropped.size ? removeEntities(p, dropped) : p
}

export function summarize(diffs: TableDiff[], choices: Record<string, Choice>) {
  const n = { added: 0, updated: 0, removed: 0, copied: 0 }
  for (const d of diffs) {
    const c = choices[d.key] ?? defaultChoice(d.status)
    if (c === 'skip') continue
    if (c === 'copy') n.copied++
    else if (d.status === 'new') n.added++
    else if (d.status === 'removed') n.removed++
    else n.updated++
  }
  return n
}
