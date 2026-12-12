import { describe, expect, it } from 'vitest'
import { newProject } from '../project'
import type { Project } from '../types'
import { projectIndex, readObject, searchDesign } from './index'
import { runTool } from './tools'

const run = (p: Project, name: string, input: Record<string, unknown>) => {
  const r = runTool(p, name, input)
  if (r.isError) throw new Error(r.output)
  return r.project
}

// An ER diagram with two tables, a class diagram, and a text of detailed design on one table.
function sample(): Project {
  let p = newProject('注文管理')
  p = run(p, 'create_diagram', { type: 'er', name: 'ER図' })
  p = run(p, 'er_apply', {
    diagram: 'ER図',
    tables: [
      { name: '顧客', physical: 'customers', columns: [{ physical: 'id', name: 'ID', type: 'BIGINT', pk: true }, { physical: 'email', name: 'メール', type: 'VARCHAR', length: '255' }] },
      {
        name: '注文',
        physical: 'orders',
        columns: [{ physical: 'id', type: 'BIGINT', pk: true }, { physical: 'customer_id', type: 'BIGINT', not_null: true }],
        foreign_keys: [{ columns: ['customer_id'], ref_table: 'customers', ref_columns: ['id'] }],
      },
    ],
  })
  p = run(p, 'set_doc', { diagram: 'ER図', object: 'orders', markdown: '## 取消ルール\n発送前のみ取消できる。' })
  p = run(p, 'create_diagram', { type: 'class', name: 'クラス図' })
  p = run(p, 'class_apply', { diagram: 'クラス図', classes: [{ name: 'Order', attributes: ['- total: Money'], operations: ['+ cancel()'] }, { name: 'Money' }], relations: [{ from: 'Order', to: 'Money', type: 'association' }] })
  return p
}

describe('project_index', () => {
  const text = projectIndex(sample(), { rev: 7 })
  it('lists every diagram and its objects, one line each', () => {
    expect(text).toContain('rev 7')
    expect(text).toContain('## ER図 | er')
    expect(text).toContain('customers (顧客)')
    expect(text).toContain('orders (注文)')
    expect(text).toContain('## クラス図 | class')
    expect(text).toMatch(/- Order — class, 1 attributes, 1 operations/)
  })
  it('marks the detailed design with its length and first heading, and does not include it', () => {
    expect(text).toMatch(/orders \(注文\).*doc \d+ chars: 取消ルール/)
    expect(text).not.toContain('発送前のみ')
  })
  it('is far shorter than the whole read', () => {
    const p = sample()
    const whole = runTool(p, 'read_project', {}).output
    expect(text.length).toBeLessThan(whole.length)
  })
})

describe('search_design', () => {
  const p = sample()
  it('finds a name, a column, a member and a detailed design, each with where it is', () => {
    expect(searchDesign(p, 'customers')).toContain('ER図 > customers (顧客)')
    expect(searchDesign(p, 'EMAIL')).toMatch(/ER図 > customers \(顧客\) : .*email/)
    expect(searchDesign(p, 'cancel')).toContain('クラス図 > Order')
    expect(searchDesign(p, '発送前')).toMatch(/ER図 > orders \(注文\) \(detail\) : .*発送前/)
  })
  it('narrows by the type of the diagram, and says when nothing matches', () => {
    expect(searchDesign(p, 'id', 20, ['class'])).toContain('no match')
    expect(searchDesign(p, 'zzz')).toContain('no match')
    expect(searchDesign(p, '')).toContain('query is required')
  })
  it('stops at the limit and says how many more there are', () => {
    expect(searchDesign(p, 'id', 1)).toMatch(/… \d+ more/)
  })
})

describe('read_object', () => {
  const p = sample()
  it('reads one table with its columns, what it points to and its detailed design', () => {
    const r = readObject(p, 'ER図', 'orders')
    if ('error' in r) throw new Error(r.error)
    expect(r.text).toContain('customer_id')
    expect(r.text).toContain('Points to: customers')
    expect(r.text).toContain('発送前のみ取消できる')
  })
  it('looks in every diagram when no diagram is given, and by a part of the name', () => {
    const r = readObject(p, '', 'ord')
    if ('error' in r) throw new Error(r.error)
    expect(r.text).toContain('ER図 (er) > orders')
  })
  it('gives an error for an unknown diagram or object', () => {
    expect('error' in readObject(p, 'nope', 'orders')).toBe(true)
    expect('error' in readObject(p, 'ER図', 'nothing')).toBe(true)
  })
  it('is reachable as tools', () => {
    expect(runTool(p, 'project_index', {}).output).toContain('ER図')
    expect(runTool(p, 'search_design', { query: 'money' }).output).toContain('Money')
    expect(runTool(p, 'read_object', { object: 'Order' }).output).toContain('cancel')
    expect(runTool(p, 'read_object', { object: 'zzz' }).isError).toBe(true)
  })
})
