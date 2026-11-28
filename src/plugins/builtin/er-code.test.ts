import { describe, expect, it } from 'vitest'
import { newColumn, newEntity, newForeignKey } from '../../diagrams/er/model'
import type { Entity, ErDiagram, Project } from '../../types'
import { buildInput } from '../convert'
import type { PluginAction, PluginInput, PluginResult } from '../types'
import { toPlantUML } from '../../diagrams/er/plantuml'
import { BUILTIN } from './index'

const pkg = BUILTIN.find((p) => p.pkg.id === 'jp.ecq.webuml.er-code')!.pkg
const runLocal = (input: PluginInput) => new Function(`${pkg.code}\nreturn run`)()(input) as Extract<PluginResult, { type: 'text' }>
const action: PluginAction = { target: 'diagram', id: 'diagram-code', label: 'x' }

const col = (name: string, over: Partial<ReturnType<typeof newColumn>> = {}) => ({ ...newColumn({ physicalName: name, logicalName: name }), type: 'INT', length: '', ...over })
const table = (name: string, logical: string, columns: ReturnType<typeof col>[], over: Partial<Entity> = {}): Entity => ({ ...newEntity('table', 1), physicalName: name, logicalName: logical, columns, ...over })

const cid = col('id', { pk: true, notNull: true })
const customers = table('customers', '顧客', [cid, col('name', { type: 'VARCHAR', length: '20', logicalName: '氏名' })], { comment: 'メモ' })
const fkCol = col('customer_id', { fk: true })
const orders = table('orders', '注文', [col('id', { pk: true, notNull: true }), fkCol], {
  foreignKeys: [newForeignKey({ columns: [fkCol.id], ref: { entityId: customers.id, schema: '', table: 'customers', columns: ['id'] } })],
})
const diagram: ErDiagram = {
  id: 'd', name: 'ER図1', type: 'er', notes: [],
  placements: [customers, orders].map((e, i) => ({ entityId: e.id, x: i * 200, y: 0 })),
  relations: [{ id: 'r1', from: customers.id, to: orders.id, type: '1-n', fromKind: 'zero-one', toKind: 'many', label: '持つ', fkId: orders.foreignKeys![0].id }],
} as unknown as ErDiagram
const project = { version: 2, id: 'p', name: 'x', createdAt: 0, updatedAt: 0, categories: [], entities: [customers, orders], actors: [], useCases: [], diagrams: [diagram] } as unknown as Project

const gen = (options: Record<string, string>) => runLocal({ ...buildInput(project, diagram, action), options })

describe('er-code plugin', () => {
  it('PlantUML matches the app export', () => {
    for (const mode of ['both', 'logical', 'physical'] as const) {
      expect(gen({ format: 'plantuml', names: mode }).text).toBe(toPlantUML(project, diagram, mode))
    }
  })

  it('Mermaid writes entities, keys and the dotted line of a non-identifying key', () => {
    const r = gen({ format: 'mermaid', names: 'both' })
    expect(r.text).toContain('erDiagram')
    expect(r.text).toContain('customers["顧客 (customers)"] {')
    expect(r.text).toContain('INT id PK')
    expect(r.text).toContain('INT customer_id FK')
    expect(r.text).toContain('customers |o..o{ orders : "持つ"')
    expect(r.filename).toBe('ER図1.mmd')
  })

  it('the table action picks the format from its id', () => {
    const sel = { ...buildInput(project, diagram, { target: 'entity', id: 'code-mermaid', label: 'x' }, { entityIds: [customers.id, orders.id] }) }
    expect(runLocal(sel).text).toContain('erDiagram')
    expect(runLocal({ ...sel, action: 'code-plantuml' }).text).toContain('@startuml')
  })
})
