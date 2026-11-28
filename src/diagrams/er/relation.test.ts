import { describe, expect, it } from 'vitest'
import { END_PLANTUML, endKinds, isIdentifying, newColumn, newEntity, newErDiagram, newForeignKey, putForeignKey, removeForeignKeys, syncKeys, withEnds } from './model'
import { migrate, newProject } from '../../project'
import type { ErDiagram, Project } from '../../types'

describe('relation ends', () => {
  it('reads old data without per-end kinds', () => {
    expect(endKinds({ type: '1-n' })).toEqual({ from: 'one', to: 'many' })
    expect(endKinds({ type: 'n-1' })).toEqual({ from: 'many', to: 'one' })
  })
  it('keeps the coarse type in step when an end changes', () => {
    const r = withEnds({ type: '1-n' as const }, 'zero-one', 'one-many')
    expect(r).toMatchObject({ type: '1-n', fromKind: 'zero-one', toKind: 'one-many' })
    expect(withEnds(r, 'many', 'one').type).toBe('n-1')
  })
  it('maps every kind to PlantUML symbols', () => {
    expect(END_PLANTUML['zero-one']).toEqual({ left: '|o', right: 'o|' })
    expect(END_PLANTUML['one-many']).toEqual({ left: '}|', right: '|{' })
    expect(`${END_PLANTUML.one.left}--${END_PLANTUML.many.right}`).toBe('||--o{')
  })
})

describe('foreign keys and lines', () => {
  const mk = () => {
    const parent = newEntity('table', 1)
    const child = newEntity('table', 2)
    child.columns.push(newColumn({ physicalName: 'parent_id', type: 'BIGINT', notNull: true }))
    const d = newErDiagram('d')
    d.placements = [parent, child].map((e, i) => ({ entityId: e.id, x: i * 300, y: 0 }))
    const p: Project = { ...newProject('t'), entities: [parent, child], diagrams: [d] }
    const key = newForeignKey({ columns: [child.columns[1].id], ref: { entityId: parent.id, schema: '', table: parent.physicalName, columns: ['id'], columnIds: [parent.columns[0].id] } })
    return { p, parent, child, key }
  }
  it('draws a line for a key when both tables are on the diagram, and only once', () => {
    const { p, parent, child, key } = mk()
    const q = syncKeys(putForeignKey(p, child.id, key))
    const rels = (q.diagrams[0] as ErDiagram).relations
    expect(rels).toHaveLength(1)
    expect(rels[0]).toMatchObject({ from: parent.id, to: child.id, fkId: key.id, fromKind: 'one', toKind: 'many' })
    expect(syncKeys(q)).toBe(q)
  })
  it('removes the line with the key and clears the FK flag', () => {
    const { p, child, key } = mk()
    const q = syncKeys(removeForeignKeys(syncKeys(putForeignKey(p, child.id, key)), new Set([key.id])))
    expect((q.diagrams[0] as ErDiagram).relations).toHaveLength(0)
    expect(q.entities[1].columns[1].fk).toBe(false)
  })
  it('follows renames of the parent table and column', () => {
    const { p, parent, child, key } = mk()
    const q = syncKeys(putForeignKey(p, child.id, key))
    const renamed = syncKeys({
      ...q,
      entities: q.entities.map((e) => (e.id === parent.id ? { ...e, physicalName: 'customers', columns: e.columns.map((c) => ({ ...c, physicalName: 'customer_id' })) } : e)),
    })
    expect(renamed.entities[1].foreignKeys![0].ref).toMatchObject({ table: 'customers', columns: ['customer_id'] })
  })
  it('tells identifying from non-identifying keys', () => {
    const { child, key } = mk()
    expect(isIdentifying(child, key)).toBe(false)
    expect(isIdentifying({ ...child, columns: child.columns.map((c) => ({ ...c, pk: true })) }, key)).toBe(true)
  })
  it('moves a legacy column ref into a table key', () => {
    const { p, parent, child } = mk()
    const legacy = {
      ...p,
      version: 2,
      entities: p.entities.map((e) => (e.id === child.id ? { ...e, columns: e.columns.map((c, i) => (i === 1 ? { ...c, ref: { schema: '', table: parent.physicalName, column: 'id' } } : c)) } : e)),
    }
    const m = migrate(JSON.parse(JSON.stringify(legacy)))
    expect(m.entities[1].foreignKeys).toHaveLength(1)
    expect(m.entities[1].columns.map((c) => c.fk)).toEqual([false, true])
    expect((m.entities[1].columns[1] as unknown as { ref?: unknown }).ref).toBeUndefined()
    expect((m.diagrams[0] as ErDiagram).relations).toHaveLength(1)
  })
})
