import { describe, expect, it } from 'vitest'
import { newColumn, newEntity, newForeignKey, EMPTY_SEQUENCE } from '../../diagrams/er/model'
import type { Entity, Project } from '../../types'
import { buildInput } from '../convert'
import type { PluginAction, PluginInput, PluginResult } from '../types'
import { BUILTIN } from './index'

const pkg = BUILTIN.find((p) => p.pkg.id === 'jp.ecq.webuml.migration-sql')!.pkg
const runLocal = (input: PluginInput) => new Function(`${pkg.code}\nreturn run`)()(input) as Extract<PluginResult, { type: 'text' }>
const action: PluginAction = { target: 'diagram', scope: 'project', id: 'migration', label: 'x' }

const col = (name: string, over: Partial<ReturnType<typeof newColumn>> = {}) => ({ ...newColumn({ physicalName: name, logicalName: name }), type: 'INT', length: '', ...over })
const table = (name: string, columns: ReturnType<typeof col>[], over: Partial<Entity> = {}): Entity => ({ ...newEntity('table', 1), physicalName: name, schema: 'public', columns, ...over })
const proj = (name: string, entities: Entity[]): Project => ({ version: 2, id: 'p', name, createdAt: 0, updatedAt: 0, categories: [], entities, actors: [], useCases: [], diagrams: [] }) as Project

const gen = (before: Project, now: Project, options: Record<string, string>) => {
  const b = buildInput(before, null, action)
  return runLocal({ ...buildInput(now, null, action), options, before: { project: b.project, entities: b.entities, sequences: b.sequences } })
}

const id = col('id', { type: 'BIGINT', pk: true, notNull: true })
const name = col('name', { type: 'VARCHAR', length: '100' })
const users = table('users', [id, name])

describe('migration-sql plugin', () => {
  it('reports no difference', () => {
    const r = gen(proj('a', [users]), proj('a', [users]), { db: 'postgresql', format: 'sql' })
    expect(r.title).toContain('差分はありません')
  })

  it('PostgreSQL: adds, alters, drops and renames columns, and creates tables', () => {
    const before = proj('a', [users])
    const nameNow = { ...name, type: 'TEXT', length: '', notNull: true }
    const now = proj('a', [
      { ...users, columns: [id, nameNow, col('email', { type: 'VARCHAR', length: '255' })] },
      table('orders', [col('id', { pk: true, notNull: true })]),
    ])
    const r = gen(before, now, { db: 'postgresql', format: 'sql' })
    expect(r.text).toContain('ALTER TABLE public.users ADD COLUMN email VARCHAR(255);')
    expect(r.text).toContain('ALTER TABLE public.users ALTER COLUMN name TYPE TEXT;')
    expect(r.text).toContain('ALTER TABLE public.users ALTER COLUMN name SET NOT NULL;')
    expect(r.text).toContain('CREATE TABLE public.orders (')
    expect(r.notes).toEqual(expect.arrayContaining([expect.stringContaining('＋ テーブル追加 orders'), expect.stringContaining('＋ カラム追加 users.email'), expect.stringContaining('～ カラム変更 users.name')]))
    // new tables come before column changes
    expect(r.text.indexOf('CREATE TABLE public.orders')).toBeLessThan(r.text.indexOf('ADD COLUMN email'))
  })

  it('renames by id instead of drop + add', () => {
    const renamed = { ...name, physicalName: 'full_name' }
    const r = gen(proj('a', [users]), proj('a', [{ ...users, columns: [id, renamed] }]), { db: 'postgresql', format: 'sql' })
    expect(r.text).toContain('ALTER TABLE public.users RENAME COLUMN name TO full_name;')
    expect(r.text).not.toContain('DROP COLUMN')
    const t = gen(proj('a', [users]), proj('a', [{ ...users, physicalName: 'members' }]), { db: 'postgresql', format: 'sql' })
    expect(t.text).toContain('ALTER TABLE public.users RENAME TO members;')
  })

  it('drops tables and handles foreign keys and indexes', () => {
    const orders = table('orders', [col('id', { pk: true, notNull: true }), col('user_id', { type: 'BIGINT' })])
    const fk = newForeignKey({ name: 'orders_user_fk', columns: [orders.columns[1].id], ref: { schema: 'public', table: 'users', columns: ['id'] } })
    const withFk = { ...orders, foreignKeys: [fk], indexes: [{ id: 'i1', name: 'orders_user_idx', unique: false, columns: [orders.columns[1].id] }] }
    const add = gen(proj('a', [users, orders]), proj('a', [users, withFk]), { db: 'postgresql', format: 'sql' })
    expect(add.text).toContain('ALTER TABLE public.orders ADD CONSTRAINT orders_user_fk FOREIGN KEY (user_id) REFERENCES public.users (id);')
    expect(add.text).toContain('CREATE INDEX orders_user_idx ON public.orders (user_id);')
    const drop = gen(proj('a', [users, withFk]), proj('a', [users]), { db: 'postgresql', format: 'sql' })
    expect(drop.text).toContain('DROP TABLE public.orders;')
  })

  it('handles sequences (PostgreSQL / Oracle) and skips them for MySQL', () => {
    const seq = { ...newEntity('sequence', 1), kind: 'sequence', physicalName: 'order_seq', schema: 'public', columns: [], sequence: { ...EMPTY_SEQUENCE, start: '1000', increment: '5' } } as Entity
    const before = proj('a', [users])
    const now = proj('a', [users, seq])
    expect(gen(before, now, { db: 'postgresql', format: 'sql' }).text).toContain('CREATE SEQUENCE public.order_seq INCREMENT BY 5 START WITH 1000;')
    expect(gen(before, now, { db: 'oracle', format: 'sql' }).text).toContain('CREATE SEQUENCE "public".order_seq START WITH 1000 INCREMENT BY 5;')
    const my = gen(before, now, { db: 'mysql', format: 'sql' })
    expect(my.title).toContain('差分はありません')
    expect(my.notes?.join('\n')).toContain('シーケンスがない')
    const changed = gen(proj('a', [users, seq]), proj('a', [users, { ...seq, sequence: { ...seq.sequence!, increment: '10' } }]), { db: 'postgresql', format: 'sql' })
    expect(changed.text).toContain('ALTER SEQUENCE public.order_seq INCREMENT BY 10;')
  })

  it('MySQL / Oracle use their own syntax and types', () => {
    const nameNow = { ...name, length: '200' }
    const now = proj('a', [{ ...users, columns: [id, nameNow, col('born', { type: 'TIMESTAMP' })] }])
    const my = gen(proj('a', [users]), now, { db: 'mysql', format: 'sql' })
    expect(my.text).toContain("ALTER TABLE `public`.`users` MODIFY COLUMN `name` VARCHAR(200) COMMENT 'name';")
    expect(my.text).toContain("ADD COLUMN `born` DATETIME COMMENT 'born';")
    const ora = gen(proj('a', [users]), now, { db: 'oracle', format: 'sql' })
    expect(ora.text).toContain('ALTER TABLE "public".users MODIFY (name VARCHAR2(200));')
    expect(ora.text).toContain('ADD (born TIMESTAMP);')
  })

  it('SQLite rebuilds the table when a column changes', () => {
    const nameNow = { ...name, type: 'TEXT', length: '' }
    const r = gen(proj('a', [users]), proj('a', [{ ...users, columns: [id, nameNow, col('email')] }]), { db: 'sqlite', format: 'sql' })
    expect(r.text).toContain('CREATE TABLE public.users__new (')
    expect(r.text).toContain('INSERT INTO public.users__new (id, name) SELECT id, name FROM public.users;')
    expect(r.text).toContain('ALTER TABLE public.users__new RENAME TO users;')
    // a plain added column is a simple ADD COLUMN
    const simple = gen(proj('a', [users]), proj('a', [{ ...users, columns: [id, name, col('email')] }]), { db: 'sqlite', format: 'sql' })
    expect(simple.text).toContain('ALTER TABLE public.users ADD COLUMN email INTEGER;')
    expect(simple.text).not.toContain('__new')
  })

  it('Flyway and Liquibase wrap the same changes', () => {
    const now = proj('a', [{ ...users, columns: [id, name, col('email', { type: 'VARCHAR', length: '255' })] }])
    const fw = gen(proj('a', [users]), now, { db: 'postgresql', format: 'flyway' })
    expect(fw.filename).toMatch(/^V\d{14}__schema_update\.sql$/)
    expect(fw.text).toContain('ADD COLUMN email VARCHAR(255);')
    const lb = gen(proj('a', [users]), now, { db: 'postgresql', format: 'liquibase' })
    expect(lb.text.startsWith('--liquibase formatted sql')).toBe(true)
    expect(lb.text).toMatch(/--changeset webuml:\d{14}-1 dbms:postgresql/)
    expect(lb.text).toContain('--rollback ALTER TABLE public.users DROP COLUMN email;')
    expect(lb.filename).toMatch(/^changelog-\d{14}\.sql$/)
  })

  it('asks for the before file', () => {
    expect(() => runLocal({ ...buildInput(proj('a', [users]), null, action), options: {} })).toThrow('改修前')
  })

  it('Liquibase YAML: DB-independent changes with rollback', () => {
    const orders = table('orders', [col('id', { type: 'BIGINT', pk: true, notNull: true, identity: true }), col('user_id', { type: 'BIGINT' })])
    const fk = newForeignKey({ name: 'orders_user_fk', columns: [orders.columns[1].id], ref: { schema: 'public', table: 'users', columns: ['id'] }, onDelete: 'CASCADE' })
    const nameNow = { ...name, type: 'TEXT', length: '', notNull: true, default: "'x'" }
    const now = proj('a', [
      { ...users, columns: [id, nameNow, col('email', { type: 'VARCHAR', length: '255', unique: true })] },
      { ...orders, foreignKeys: [fk], indexes: [{ id: 'i1', name: 'orders_user_idx', unique: false, columns: [orders.columns[1].id] }] },
    ])
    const r = gen(proj('a', [users]), now, { db: 'postgresql', format: 'liquibase-yaml' })
    expect(r.filename).toMatch(/^changelog-\d{14}\.yaml$/)
    expect(r.text).toContain('databaseChangeLog:')
    expect(r.text).toContain('- createTable:')
    expect(r.text).toContain('tableName: "orders"')
    expect(r.text).toContain('autoIncrement: true')
    expect(r.text).toContain('- addColumn:')
    expect(r.text).toContain('- modifyDataType:')
    expect(r.text).toContain('newDataType: "TEXT"')
    expect(r.text).toContain('- addNotNullConstraint:')
    expect(r.text).toContain('defaultValue: "x"')
    expect(r.text).toContain('unique: true') // email is a new column: UNIQUE is in its constraints
  })
  it('Liquibase YAML: renames, drops and sequences', () => {
    const seq = { ...newEntity('sequence', 1), kind: 'sequence', physicalName: 'order_seq', schema: 'public', columns: [], sequence: { ...EMPTY_SEQUENCE, start: '1000' } } as Entity
    const renamed = { ...name, physicalName: 'full_name' }
    const now = proj('a', [{ ...users, columns: [id, renamed] }, seq])
    const r = gen(proj('a', [users]), now, { db: 'postgresql', format: 'liquibase-yaml' })
    expect(r.text).toContain('- renameColumn:')
    expect(r.text).toContain('oldColumnName: "name"')
    expect(r.text).toContain('- createSequence:')
    expect(r.text).toContain('startValue: 1000')
    expect(r.text).toContain('rollback:')
    expect(r.text).toContain('- dropSequence:')
    const gone = gen(proj('a', [users]), proj('a', []), { db: 'sqlite', format: 'liquibase-yaml' })
    expect(gone.text).toContain('- dropTable:')
    expect(gone.text).not.toContain('__new')
  })
})
