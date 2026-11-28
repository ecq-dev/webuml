import { describe, expect, it } from 'vitest'
import { toUseCasePlantUML } from './export'
import { newUcDiagram, normalizeUcProject } from './model'
import type { Project, UcDiagram } from '../../types'

describe('an actor placed twice in one diagram', () => {
  it('is drawn twice and each placement keeps its own lines', () => {
    const d: UcDiagram = {
      ...newUcDiagram('UC'),
      ucPlacements: [
        { kind: 'actor', refId: 'a1', x: 0, y: 0 },
        { id: 'a1b', kind: 'actor', refId: 'a1', x: 0, y: 200 },
        { kind: 'usecase', refId: 'u1', x: 300, y: 0 },
        { kind: 'usecase', refId: 'u2', x: 300, y: 200 },
      ],
      ucLinks: [
        { id: 'l1', detail: '', from: 'a1', to: 'u1', type: 'association' },
        { id: 'l2', detail: '', from: 'a1b', to: 'u2', type: 'association' },
      ],
    }
    const p = normalizeUcProject({
      actors: [{ id: 'a1', name: 'User', kind: 'person' }],
      useCases: [
        { id: 'u1', name: 'A' },
        { id: 'u2', name: 'B' },
      ],
      diagrams: [d],
    } as unknown as Project)
    const out = toUseCasePlantUML(p, d)
    expect(out.match(/^actor "User"/gm)).toHaveLength(2)
    expect(out).toContain('A1 -- UC1')
    expect(out).toContain('A2 -- UC2')
  })
})
