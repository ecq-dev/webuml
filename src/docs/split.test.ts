import { describe, expect, it } from 'vitest'
import { newProject } from '../project'
import { runTool } from '../ai/tools'
import { DIAGRAM_DOC } from './normalize'
import { applyDocs, diffDocs, joinDocs, splitDocs } from './split'
import type { Project } from '../types'

const withDocs = (): Project => {
  let p = runTool(newProject('x'), 'create_diagram', { type: 'er', name: 'A' }).project
  p = runTool(p, 'create_diagram', { type: 'class', name: 'B' }).project
  return { ...p, diagrams: p.diagrams.map((d, i) => (i === 0 ? { ...d, docs: { [DIAGRAM_DOC]: '# 図の説明', t1: '## テーブル' } } : d)) }
}

describe('Markdown kept apart from the project', () => {
  it('split takes the docs out, join puts them back as they were', () => {
    const p = withDocs()
    const { core, rows } = splitDocs(p)
    expect(rows).toHaveLength(2)
    expect(core.diagrams.every((d) => d.docs === undefined)).toBe(true)
    expect(joinDocs(core, rows)).toEqual(p)
  })

  it('a project without docs is left as it is', () => {
    const p = runTool(newProject('x'), 'create_diagram', { type: 'er', name: 'A' }).project
    const { core, rows } = splitDocs(p)
    expect(core).toBe(p)
    expect(rows).toEqual([])
    expect(joinDocs(core, rows)).toBe(core)
  })

  it('empty text is not stored', () => {
    const p = withDocs()
    const q = { ...p, diagrams: p.diagrams.map((d, i) => (i === 0 ? { ...d, docs: { a: '  ', b: 'x' } } : d)) }
    expect(splitDocs(q).rows.map((r) => r.objectId)).toEqual(['b'])
  })

  it('diffDocs lists only what changed', () => {
    const a = splitDocs(withDocs()).rows
    expect(diffDocs(a, a)).toEqual({ upserts: [], deletes: [] })
    const b = [{ ...a[0], body: 'changed' }, { diagramId: 'd9', objectId: 'n', body: 'new' }]
    const d = diffDocs(a, b)
    expect(d.upserts.map((r) => r.body)).toEqual(['changed', 'new'])
    expect(d.deletes).toEqual([{ diagramId: a[1].diagramId, objectId: a[1].objectId }])
  })

  it('rows win over what a not yet split project holds', () => {
    const p = withDocs()
    const rows = [{ diagramId: p.diagrams[0].id, objectId: 't1', body: 'newer' }]
    expect(joinDocs(p, rows).diagrams[0].docs).toEqual({ [DIAGRAM_DOC]: '# 図の説明', t1: 'newer' })
  })

  it('applyDocs: the rows after what changed, the same as the rows that were wanted', () => {
    const a = splitDocs(withDocs()).rows
    const b = [{ ...a[0], body: 'changed' }, { diagramId: 'd9', objectId: 'n', body: 'new' }]
    const next = applyDocs(a, diffDocs(a, b))
    const key = (r: { diagramId: string; objectId: string; body: string }) => `${r.diagramId}/${r.objectId}/${r.body}`
    expect(next.map(key).sort()).toEqual(b.map(key).sort())
  })
})
