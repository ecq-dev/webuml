import { describe, expect, it } from 'vitest'
import { newColumn } from '../diagrams/er/model'
import { newProject } from '../project'
import type { Entity, Project } from '../types'
import { applyDiff, defaultChoice, diffTables, type Choice } from './diff'
import code from '../plugins/builtin/import-postgres.js?raw'
import sample from '../plugins/builtin/__fixtures__/sample.sql?raw'
// The parser is plugin code (a plain script); load its functions the way the sandbox would.
const { parseDumpText } = new Function(`${code}\nreturn { parseDumpText }`)() as { parseDumpText: (t: string) => { tables: any[]; schemas: string[]; sequences: any[] } }

const apply = (p: Project, text: string, choices: Record<string, Choice> = {}, commentAsLogical = true) => {
  const diffs = diffTables(p, parseDumpText(text))
  return { diffs, project: applyDiff(p, diffs, choices, { commentAsLogical }) }
}
const find = (p: Project, name: string, schema?: string) => p.entities.find((e) => e.physicalName === name && (schema === undefined || e.schema === schema))!

describe('first import', () => {
  const first = apply(newProject('t'), sample)
  it('adds every table as an entity without placing it in a diagram', () => {
    expect(first.diffs.every((d) => d.status === 'new')).toBe(true)
    expect(first.project.entities.map((e) => `${e.schema}.${e.physicalName}`).sort()).toEqual(['public.logs_2024', 'public.order_items', 'public.user_summary', 'public.users', 'sales.orders'])
    expect(first.project.diagrams.every((d) => d.type !== 'er' || d.placements.length === 0)).toBe(true)
  })
  it('uses the comment as the logical name when asked', () => {
    const u = find(first.project, 'users')
    expect(u.logicalName).toBe('ユーザー')
    expect(u.columns.find((c) => c.physicalName === 'name')).toMatchObject({ logicalName: '氏名', fk: false, notNull: true })
    const orders = find(first.project, 'orders')
    expect(orders.columns.find((c) => c.physicalName === 'user_id')).toMatchObject({ fk: true })
    expect(orders.foreignKeys).toMatchObject([{ name: 'orders_user_fk', ref: { table: 'users', columns: ['id'] }, onDelete: 'CASCADE' }])
  })
})

describe('re-import', () => {
  const base = apply(newProject('t'), sample).project
  // The user edits logical names / comments and reorders columns between imports.
  const edited: Project = {
    ...base,
    entities: base.entities.map((e): Entity =>
      e.physicalName === 'users'
        ? { ...e, logicalName: '会員', comment: 'メモ', columns: [...e.columns].reverse().map((c) => (c.physicalName === 'email' ? { ...c, logicalName: 'メール' } : c)) }
        : e,
    ),
  }

  it('reports no changes for the same dump', () => {
    const d = diffTables(edited, parseDumpText(sample))
    expect(d.filter((x) => x.status !== 'same')).toEqual([])
  })

  it('applies only the differences and keeps user edits', () => {
    const changed = sample
      .replace("name character varying(255) NOT NULL,", "name character varying(100) NOT NULL,\n    nickname text,")
      .replace("email character varying(255),\n", "")
    const r = apply(edited, changed)
    const u = find(r.project, 'users')
    const changes = r.diffs.find((d) => d.key === 'public.users')!.changes
    expect(changes.map((c) => `${c.kind}:${c.name}`).sort()).toEqual(['add:nickname', 'change:name', 'remove:email', 'remove:インデックス'])
    expect(u.logicalName).toBe('会員')
    expect(u.comment).toBe('メモ')
    expect(u.columns.find((c) => c.physicalName === 'name')).toMatchObject({ length: '100', logicalName: '氏名' })
    expect(u.columns.some((c) => c.physicalName === 'email')).toBe(false)
    // The user's (reversed) order survives; the new column goes after its predecessor in the dump.
    const names = u.columns.map((c) => c.physicalName)
    expect(names.indexOf('nickname')).toBe(names.indexOf('name') + 1)
    // Untouched tables are not changed.
    expect(find(r.project, 'orders')).toBe(find(edited, 'orders'))
  })

  it('keeps ids stable so diagram placements survive', () => {
    const r = apply(edited, sample.replace('note text DEFAULT', 'memo text DEFAULT'))
    expect(find(r.project, 'order_items').id).toBe(find(edited, 'order_items').id)
  })

  it('flags removed tables but keeps them unless chosen', () => {
    const without = sample.replace(/CREATE TABLE sales\.orders \([\s\S]*?\n\);\n/, '')
    const diffs = diffTables(edited, parseDumpText(without))
    const gone = diffs.find((d) => d.key === 'sales.orders')!
    expect(gone.status).toBe('removed')
    expect(defaultChoice(gone.status)).toBe('skip')
    expect(applyDiff(edited, diffs, {}, { commentAsLogical: true }).entities.some((e) => e.physicalName === 'orders')).toBe(true)
    expect(applyDiff(edited, diffs, { [gone.key]: 'apply' }, { commentAsLogical: true }).entities.some((e) => e.physicalName === 'orders')).toBe(false)
  })

  it('does not flag hand-made tables as removed, and matches them by name', () => {
    const manual: Project = { ...newProject('m'), entities: [{ id: 'm1', kind: 'table', logicalName: '手書き', physicalName: 'users', categoryId: null, comment: '', columns: [newColumn({ physicalName: 'id', type: 'BIGINT', length: '', pk: true })] }, { id: 'm2', kind: 'table', logicalName: '別', physicalName: 'other', categoryId: null, comment: '', columns: [] }] }
    const diffs = diffTables(manual, parseDumpText(sample))
    expect(diffs.find((d) => d.key === 'public.users')!.entity?.id).toBe('m1')
    expect(diffs.some((d) => d.status === 'removed')).toBe(false)
    const r = applyDiff(manual, diffs, {}, { commentAsLogical: true })
    expect(find(r, 'users').id).toBe('m1')
    expect(find(r, 'users').logicalName).toBe('手書き')
    expect(find(r, 'users').schema).toBe('public')
  })

  it('can add a changed table as a copy instead', () => {
    const r = apply(edited, sample.replace('nickname_placeholder', ''), { 'public.users': 'copy' })
    expect(r.project.entities.filter((e) => e.physicalName.startsWith('users')).length).toBe(2)
  })
})

describe('sequences', () => {
  const dump = (opts: string) => (parseDumpText(`CREATE TABLE public.t (id integer);\nCREATE SEQUENCE public.no_seq START WITH 1 ${opts};`))
  // The plugin result goes through parseImport, which turns sequences into tables of kind 'sequence'.
  const asTables = (d: ReturnType<typeof dump>) => ({
    schemas: d.schemas,
    tables: [...d.tables, ...d.sequences.map(({ schema, name, comment, ...sequence }: any) => ({ schema, name, comment, kind: 'sequence', columns: [], sequence }))],
  })
  const run = (p: Project, d: { tables: any[]; schemas: string[] }, choices: Record<string, Choice> = {}) => applyDiff(p, diffTables(p, d as any), choices, { commentAsLogical: true })
  it('adds, updates and removes sequences like tables', () => {
    const p1 = run(newProject('t'), asTables(dump('')))
    const q = p1.entities.find((e) => e.kind === 'sequence')!
    expect(q).toMatchObject({ schema: 'public', physicalName: 'no_seq', columns: [], sequence: { start: '1', cycle: false } })
    const d = diffTables(p1, asTables(dump('INCREMENT BY 5 CYCLE')) as any)
    expect(d.find((x) => x.key === 'seq:public.no_seq')).toMatchObject({ status: 'changed', changes: [{ name: 'シーケンス', details: ['増分 既定 → 5', 'CYCLE なし → あり'] }] })
    const p2 = run(p1, asTables(dump('INCREMENT BY 5 CYCLE')))
    expect(p2.entities.find((e) => e.kind === 'sequence')).toMatchObject({ id: q.id, sequence: { increment: '5', cycle: true } })
    const gone = { tables: asTables(dump('')).tables.filter((t: any) => t.kind !== 'sequence'), schemas: ['public'] }
    expect(diffTables(p2, gone as any).find((x) => x.entity?.kind === 'sequence')).toMatchObject({ status: 'removed' })
    expect(run(p2, gone, { 'seq:public.no_seq': 'apply' }).entities.some((e) => e.kind === 'sequence')).toBe(false)
  })
})
