import { describe, expect, it } from 'vitest'
import { newProject } from '../project'
import { runTool } from '../ai/tools'
import { withDoc } from '../docs/docs'
import type { Project } from '../types'
import { diffProjects, diffToMarkdown, lineDiff, neighbours } from './projectDiff'

const shop = (): Project => {
  let p = newProject('通販')
  p = runTool(p, 'er_apply', {
    diagram: 'ER図1',
    tables: [
      { name: '顧客', physical: 'customers', columns: [{ name: 'ID', physical: 'id', type: 'BIGINT', pk: true }, { name: '氏名', physical: 'name', type: 'VARCHAR(100)', not_null: true }] },
      { name: '注文', physical: 'orders', columns: [{ name: 'ID', physical: 'id', type: 'BIGINT', pk: true }, { name: '顧客ID', physical: 'customer_id', type: 'BIGINT' }], foreign_keys: [{ columns: ['customer_id'], ref_table: 'customers', ref_columns: ['id'] }] },
    ],
  }).project
  p = runTool(p, 'create_diagram', { type: 'usecase', name: '注文' }).project
  p = runTool(p, 'usecase_apply', {
    diagram: '注文',
    actors: [{ name: '顧客' }],
    use_cases: [
      { name: '注文する', primary_actor: '顧客', basic_flow: ['1. 商品を選ぶ', '2. 金額を表示する'] },
      { name: '支払う', primary_actor: '顧客' },
    ],
    links: [{ from: '注文する', to: '支払う', type: 'include' }],
  }).project
  return p
}
const er = (p: Project, name: string) => p.entities.find((e) => e.physicalName === name)!

describe('lineDiff', () => {
  it('tells added and removed lines, ignoring order and blank lines', () => {
    expect(lineDiff('a\nb\n\nc', 'c\nb\nd')).toEqual({ removed: ['a'], added: ['d'] })
    expect(lineDiff('a\na', 'a')).toEqual({ removed: ['a'], added: [] })
  })
})

describe('diffProjects', () => {
  it('has no changes between equal projects', () => {
    const p = shop()
    expect(diffProjects(p, p).changes).toEqual([])
    expect(diffToMarkdown(p, p)).toContain('変更はありません')
  })

  it('follows a table by id: columns added, changed and removed, and a rename is a change', () => {
    const a = shop()
    const b: Project = {
      ...a,
      entities: a.entities.map((e) =>
        e.physicalName === 'customers'
          ? { ...e, physicalName: 'clients', columns: [...e.columns.map((c) => (c.physicalName === 'name' ? { ...c, type: 'TEXT', length: '' } : c)), { ...e.columns[0], id: 'new-col', physicalName: 'email', logicalName: 'メール', pk: false }] }
          : e,
      ),
    }
    const d = diffProjects(a, b).changes.filter((c) => c.area === 'table')
    expect(d).toHaveLength(1)
    expect(d[0].kind).toBe('changed')
    const text = d[0].details.join('\n')
    expect(text).toContain('customers -> clients')
    expect(text).toContain('VARCHAR -> TEXT')
    expect(text).toContain('+ 列 email')
    // the table that points at it is a neighbour to check again
    expect(neighbours(a, b, diffProjects(a, b)).tables).toContain('orders')
  })

  it('shows an added and a removed table, and an added foreign key', () => {
    const a = shop()
    const b: Project = { ...a, entities: a.entities.filter((e) => e.physicalName !== 'orders') }
    expect(diffProjects(a, b).changes.find((c) => c.area === 'table')).toMatchObject({ kind: 'removed', name: 'orders' })
    expect(diffProjects(b, a).changes.find((c) => c.area === 'table')).toMatchObject({ kind: 'added', name: 'orders' })
    const noFk: Project = { ...a, entities: a.entities.map((e) => (e.physicalName === 'orders' ? { ...e, foreignKeys: [] } : e)) }
    expect(diffProjects(noFk, a).changes.find((c) => c.area === 'table')!.details.join()).toContain('FK(customer_id) -> customers')
  })

  it('shows what changed in the flow of a use case, and the related ones to check again', () => {
    const a = shop()
    const b: Project = { ...a, useCases: a.useCases.map((u) => (u.name === '注文する' ? { ...u, basicFlow: u.basicFlow + '\n3. 在庫を引き当てる', exceptionFlows: '在庫がない: 通知する' } : u)) }
    const diff = diffProjects(a, b)
    const uc = diff.changes.find((c) => c.area === 'usecase')!
    expect(uc.name).toContain('注文する')
    expect(uc.details.join('\n')).toContain('+ 3. 在庫を引き当てる')
    expect(uc.details.join('\n')).toContain('在庫がない')
    const md = diffToMarkdown(a, b, { purpose: 'test', from: 'v1', to: '現在' })
    expect(md).toContain('## ユースケース')
    expect(md).toContain('テスト:')
    expect(md).not.toContain('実装:')
    expect(md).toContain('この一覧にない物は、変わっていません')
  })

  it('shows diagrams added, removed and renamed, and the lines of a diagram that changed', () => {
    const a = runTool(shop(), 'create_diagram', { type: 'sequence', name: '注文の流れ' }).project
    const seq = runTool(a, 'sequence_apply', { diagram: '注文の流れ', participants: [{ name: '顧客' }, { name: '店' }], messages: [{ from: '顧客', to: '店', label: '注文する' }] }).project
    const d = diffProjects(a, seq).changes.find((c) => c.area === 'diagram')!
    expect(d.kind).toBe('changed')
    expect(d.details.join('\n')).toContain('注文する')
    const renamed: Project = { ...seq, diagrams: seq.diagrams.map((x) => (x.name === '注文の流れ' ? { ...x, name: '注文シーケンス' } : x)) }
    expect(diffProjects(seq, renamed).changes.find((c) => c.area === 'diagram')!.details.join()).toContain('注文の流れ -> 注文シーケンス')
    const gone: Project = { ...seq, diagrams: seq.diagrams.filter((x) => x.name !== '注文の流れ') }
    expect(diffProjects(seq, gone).changes.find((c) => c.area === 'diagram')).toMatchObject({ kind: 'removed', name: '注文の流れ' })
    expect(diffProjects(gone, seq).changes.find((c) => c.area === 'diagram')).toMatchObject({ kind: 'added' })
  })

  it('shows the detailed design (Markdown), the design rules and a class that changed', () => {
    const a = shop()
    const d0 = a.diagrams[0]
    const cust = er(a, 'customers').id
    const b: Project = { ...a, rules: '物理名はsnake_case', diagrams: a.diagrams.map((x) => (x.id === d0.id ? withDoc(x, cust, '氏名は100文字まで') : x)) }
    const diff = diffProjects(a, b)
    expect(diff.changes.find((c) => c.area === 'doc')).toMatchObject({ kind: 'added', name: 'customers' })
    expect(diff.changes.find((c) => c.area === 'rules')!.details.join()).toContain('snake_case')
    let c1 = runTool(newProject('C'), 'create_diagram', { type: 'class', name: 'ドメイン' }).project
    c1 = runTool(c1, 'class_apply', { diagram: 'ドメイン', classes: [{ name: 'Order', attributes: ['- id: Long'] }] }).project
    const c2 = runTool(c1, 'class_apply', { diagram: 'ドメイン', classes: [{ name: 'Order', attributes: ['- id: Long', '- total: Money'] }] }).project
    const cl = diffProjects(c1, c2).changes.find((c) => c.area === 'class')!
    expect(cl).toMatchObject({ kind: 'changed', name: 'Order' })
    expect(cl.details.join('\n')).toContain('+ - total: Money')
  })
})
