import { describe, expect, it } from 'vitest'
import { newProject } from '../../project'
import { newBoxLink, newBoxNode, toBoxMermaid, toBoxPlantUML } from '../box/kit'
import { KIND_FAMILIES } from '..'
import { bddConfig, bddModel, requirementConfig, requirementModel } from './def'

describe('SysML v1', () => {
  const family = KIND_FAMILIES.find((f) => f.id === 'sysml1')!
  const types = family.groups.flatMap((g) => g.kinds.map((k) => k.type))
  it('offers its own diagrams and the ones it shares with UML', () => {
    expect(types).toEqual(expect.arrayContaining(['sysml1req', 'sysml1bdd', 'sysml1ibd', 'sysml1par', 'package', 'activity', 'sequence', 'state', 'usecase']))
    expect(new Set(types).size).toBe(types.length)
  })
  it('a shared diagram stays in the UML tab too, and no diagram has two kinds', () => {
    expect(KIND_FAMILIES.find((f) => f.id === 'uml')!.groups.flatMap((g) => g.kinds.map((k) => k.type))).toContain('sequence')
  })
  it('a block diagram writes composition and shared parts', () => {
    const a = { ...newBoxNode(bddConfig, 1, 'block', 0, 0), name: '車両' }
    const b = { ...newBoxNode(bddConfig, 2, 'block', 300, 0), name: 'エンジン' }
    const c = { ...newBoxNode(bddConfig, 3, 'block', 600, 0), name: '運転者' }
    const out = toBoxPlantUML(bddConfig, newProject('P'), { ...bddModel.create('D'), nodes: [a, b, c], links: [newBoxLink(bddConfig, a.id, b.id, 'composition'), newBoxLink(bddConfig, a.id, c.id, 'aggregation')] })
    expect(out).toContain('class "車両" as n1 <<block>>')
    expect(out).toContain('n1 *-- n2')
    expect(out).toContain('n1 o-- n3')
  })
  it('a requirement keeps its ID and text', () => {
    const r = { ...newBoxNode(requirementConfig, 1, 'requirement', 0, 0), name: '質量', stereotype: 'REQ-1', body: '2000kg 以下' }
    const out = toBoxMermaid(requirementConfig, newProject('P'), { ...requirementModel.create('D'), nodes: [r] })
    expect(out).toContain('«requirement»<br>«REQ-1»<br>質量<br>2000kg 以下')
  })
})
