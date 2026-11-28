import { describe, expect, it } from 'vitest'
import { newProject } from '../project'
import { runTool } from '../ai/tools'
import { withDoc } from '../docs/docs'
import type { Project } from '../types'
import { mergeProjects } from './projectMerge'

const base = (): Project => {
  let p = { ...newProject('親'), id: 'parent-0001' }
  p = runTool(p, 'er_apply', {
    diagram: 'ER図1',
    tables: [
      { name: '顧客', physical: 'customers', columns: [{ name: 'ID', physical: 'id', type: 'BIGINT', pk: true }, { name: '氏名', physical: 'name', type: 'VARCHAR(100)' }] },
      { name: '注文', physical: 'orders', columns: [{ name: 'ID', physical: 'id', type: 'BIGINT', pk: true }] },
    ],
  }).project
  p = runTool(p, 'create_diagram', { type: 'usecase', name: '注文' }).project
  p = runTool(p, 'usecase_apply', { diagram: '注文', actors: [{ name: '顧客' }], use_cases: [{ name: '注文する', primary_actor: '顧客', basic_flow: ['1. 商品を選ぶ'] }] }).project
  return p
}
const edit = (p: Project, f: (p: Project) => Project): Project => f(JSON.parse(JSON.stringify(p)))
const col = (p: Project, t: string, c: string) => p.entities.find((e) => e.physicalName === t)!.columns.find((x) => x.physicalName === c)!
const names = (p: Project) => p.entities.map((e) => e.physicalName).sort()

describe('mergeProjects', () => {
  it('takes what only the source changed, keeps what only the target changed, and has no conflict', () => {
    const b = base()
    const ours = edit(b, (p) => {
      p.entities.find((e) => e.physicalName === 'customers')!.comment = '顧客マスタ'
      return p
    })
    const theirs = edit(b, (p) => {
      col(p, 'orders', 'id').comment = '注文ID'
      p.entities.push({ ...p.entities[1], id: 'e-new', physicalName: 'items', logicalName: '商品', columns: [] })
      return p
    })
    const r = mergeProjects(b, ours, theirs)
    expect(r.conflicts).toEqual([])
    expect(names(r.merged)).toEqual(['customers', 'items', 'orders'])
    expect(r.merged.entities.find((e) => e.physicalName === 'customers')!.comment).toBe('顧客マスタ')
    expect(col(r.merged, 'orders', 'id').comment).toBe('注文ID')
  })

  it('merges changes of different columns of the same table, and of different fields of a use case', () => {
    const b = base()
    const ours = edit(b, (p) => {
      col(p, 'customers', 'name').type = 'TEXT'
      p.useCases[0].summary = '商品を注文する'
      return p
    })
    const theirs = edit(b, (p) => {
      col(p, 'customers', 'id').comment = 'キー'
      p.useCases[0].exceptionFlows = '在庫なし: 通知'
      return p
    })
    const r = mergeProjects(b, ours, theirs)
    expect(r.conflicts).toEqual([])
    expect(col(r.merged, 'customers', 'name').type).toBe('TEXT')
    expect(col(r.merged, 'customers', 'id').comment).toBe('キー')
    expect(r.merged.useCases[0].summary).toBe('商品を注文する')
    expect(r.merged.useCases[0].exceptionFlows).toBe('在庫なし: 通知')
  })

  it('reports what both changed differently, keeps the target, and applies the choice', () => {
    const b = base()
    const ours = edit(b, (p) => {
      col(p, 'customers', 'name').type = 'TEXT'
      return p
    })
    const theirs = edit(b, (p) => {
      col(p, 'customers', 'name').type = 'CHAR'
      return p
    })
    const r = mergeProjects(b, ours, theirs)
    expect(r.conflicts).toHaveLength(1)
    expect(r.conflicts[0].title).toContain('name')
    expect(r.conflicts[0]).toMatchObject({ ours: 'TEXT', theirs: 'CHAR', base: 'VARCHAR' })
    expect(col(r.merged, 'customers', 'name').type).toBe('TEXT')
    const t = mergeProjects(b, ours, theirs, { [r.conflicts[0].path]: 'theirs' })
    expect(t.conflicts).toEqual([])
    expect(col(t.merged, 'customers', 'name').type).toBe('CHAR')
    expect(mergeProjects(b, ours, theirs, { [r.conflicts[0].path]: 'ours' }).conflicts).toEqual([])
  })

  it('applies a removal, and reports a removal against a change', () => {
    const b = base()
    const removed = edit(b, (p) => {
      p.entities = p.entities.filter((e) => e.physicalName !== 'orders')
      return p
    })
    expect(names(mergeProjects(b, b, removed).merged)).toEqual(['customers'])
    const changed = edit(b, (p) => {
      col(p, 'orders', 'id').comment = '変更'
      return p
    })
    const r = mergeProjects(b, changed, removed)
    expect(r.conflicts).toHaveLength(1)
    expect(names(r.merged)).toEqual(['customers', 'orders'])
    expect(names(mergeProjects(b, changed, removed, { [r.conflicts[0].path]: 'theirs' }).merged)).toEqual(['customers'])
  })

  it('merges the detailed design per object and the rules, and never conflicts on positions', () => {
    const b = base()
    const cust = b.entities[0].id
    const ord = b.entities[1].id
    const ours = edit(b, (p) => {
      p.diagrams[0] = withDoc(p.diagrams[0], cust, '氏名は必須')
      p.rules = '物理名はsnake_case'
      const pl = (p.diagrams[0] as any).placements[0]
      pl.x = 500
      return p
    })
    const theirs = edit(b, (p) => {
      p.diagrams[0] = withDoc(p.diagrams[0], ord, '注文の状態を持つ')
      ;(p.diagrams[0] as any).placements[0].x = 900
      return p
    })
    const r = mergeProjects(b, ours, theirs)
    expect(r.conflicts).toEqual([])
    expect(r.merged.diagrams[0].docs).toMatchObject({ [cust]: '氏名は必須', [ord]: '注文の状態を持つ' })
    expect(r.merged.rules).toBe('物理名はsnake_case')
    expect((r.merged.diagrams[0] as any).placements[0].x).toBe(500)
  })

  it('keeps the name of the target, and a diagram added by the source comes along', () => {
    const b = base()
    const ours = { ...b, name: '親(本線)' }
    const theirs = runTool({ ...b, name: '枝' }, 'create_diagram', { type: 'sequence', name: '注文の流れ' }).project
    const r = mergeProjects(b, ours, theirs)
    expect(r.merged.name).toBe('親(本線)')
    expect(r.merged.id).toBe('parent-0001')
    expect(r.merged.diagrams.map((d) => d.name)).toContain('注文の流れ')
    expect(mergeProjects(b, b, b).conflicts).toEqual([])
  })
})
