import { newColumn, newEntity, newErDiagram, newForeignKey } from '../diagrams/er/model'
import { newClassBox, newClassDiagram, newRelation } from '../diagrams/class/model'
import { newProject } from '../project'
import type { ClassDiagram, Entity, ErDiagram, Project } from '../types'

// A project of the size the performance work is measured with (not used by the app).
// tables: ER tables with `columns` columns each (every table after the first has a foreign key to the previous one); classes: classes with `members` attributes
// and operations each, spread over `diagrams` diagrams of each kind.
export function bigProject(o: { tables?: number; columns?: number; classes?: number; members?: number; diagrams?: number } = {}): Project {
  const { tables = 500, columns = 30, classes = 300, members = 20, diagrams = 15 } = o
  const entities: Entity[] = []
  for (let i = 0; i < tables; i++) {
    const e = newEntity('table', i + 1)
    e.physicalName = `table_${i}`
    e.columns = [newColumn({ logicalName: 'ID', physicalName: 'id', type: 'BIGINT', pk: true, notNull: true })]
    for (let c = 1; c < columns; c++) e.columns.push(newColumn({ logicalName: `列${c}`, physicalName: `col_${c}`, type: 'VARCHAR(255)' }))
    const prev = entities[i - 1]
    if (prev) {
      const fkCol = e.columns[1]
      fkCol.fk = true
      e.foreignKeys = [newForeignKey({ columns: [fkCol.id], ref: { entityId: prev.id, schema: '', table: prev.physicalName, columns: ['id'], columnIds: [prev.columns[0].id] } })]
    }
    entities.push(e)
  }
  const er: ErDiagram[] = []
  for (let d = 0; d < diagrams; d++) {
    const g = newErDiagram(`ER${d + 1}`)
    const mine = entities.filter((_, i) => i % diagrams === d)
    g.placements = mine.map((e, i) => ({ entityId: e.id, x: (i % 20) * 400, y: Math.floor(i / 20) * 500 }))
    g.styles = Object.fromEntries(mine.slice(0, 20).map((e) => [e.id, { fill: '#fde68a' }]))
    g.docs = Object.fromEntries(mine.slice(0, 20).map((e) => [e.id, `# ${e.physicalName}\n\n${'詳細設計の本文。'.repeat(50)}`]))
    er.push(g)
  }
  const cl: ClassDiagram[] = []
  for (let d = 0; d < diagrams; d++) {
    const g = newClassDiagram(`クラス${d + 1}`)
    const per = Math.ceil(classes / diagrams)
    for (let i = 0; i < per; i++) {
      const c = newClassBox(d * per + i + 1, 'class', (i % 15) * 300, Math.floor(i / 15) * 400)
      c.attributes = Array.from({ length: members }, (_, k) => `+attr${k}: String`).join('\n')
      c.operations = Array.from({ length: members }, (_, k) => `+op${k}(): void`).join('\n')
      c.memberIds = { attributes: Array.from({ length: members }, (_, k) => `${c.id}-a${k}`), operations: Array.from({ length: members }, (_, k) => `${c.id}-o${k}`) }
      g.classes.push(c)
      if (i) g.relations.push(newRelation(g.classes[i - 1].id, c.id))
    }
    cl.push(g)
  }
  return { ...newProject('大規模'), entities, diagrams: [...er, ...cl] }
}
