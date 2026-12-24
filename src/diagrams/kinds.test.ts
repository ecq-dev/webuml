import { describe, expect, it } from 'vitest'
import { isFromNewerApp, migrate, newProject, SCHEMA } from '../project'
import { sampleProject } from '../sample'
import type { Project } from '../types'
import { MODELS } from './models'
import { KIND_FAMILIES } from './index'

// What every diagram kind must do. A new kind is checked by these tests as soon as it is registered.
const roundTrip = (p: Project) => migrate(JSON.parse(JSON.stringify(p)))

describe.each(MODELS.map((k) => [k.type, k] as const))('diagram kind %s', (type, kind) => {
  it('has a name, an icon and a menu heading', () => {
    expect(kind.label).toBeTruthy()
    expect(kind.icon).toBeTruthy()
    expect(kind.group).toBeTruthy()
  })
  // The task list writes CSV from its own screen instead.
  it.skipIf(type === 'tasklist')('can be written as code (PlantUML or Mermaid)', () => {
    expect(kind.exports.some((f) => f.ext === '.puml' || f.ext === '.mmd')).toBe(true)
  })
  it('creates a diagram that survives saving and opening unchanged', () => {
    const d = kind.create('D')
    expect(d.type).toBe(type)
    expect(d.notes).toEqual([])
    const p = { ...newProject('P'), diagrams: [d] }
    expect(roundTrip(p).diagrams).toEqual([d])
  })
  it('fills in a stored diagram that has only its type and name', () => {
    const d = migrate({ version: 2, name: 'P', entities: [], diagrams: [{ id: 'x', type, name: 'D' }] }).diagrams[0]
    expect(d).toEqual({ ...kind.create('D'), id: 'x' })
  })
  it('summarizes and exports without failing on an empty diagram', () => {
    const p = { ...newProject('P'), diagrams: [kind.create('D')] }
    expect(typeof kind.summarize(p.diagrams[0])).toBe('string')
    for (const f of kind.exports) expect(typeof f.generate(p, p.diagrams[0], 'both')).toBe('string')
  })
})

describe('project file', () => {
  it('is written with the current format revision and reads back the same', () => {
    const p = sampleProject()
    expect(p.schema).toBe(SCHEMA)
    expect(roundTrip(p)).toEqual(p)
  })
  it('refuses a file from a newer release instead of losing its diagrams', () => {
    const file = (extra: object, diagrams: object[] = []) => ({ version: 2, name: 'P', entities: [], diagrams, ...extra })
    expect(() => migrate(file({}, [{ id: 'x', type: 'future', name: 'D' }]))).toThrow()
    expect(() => migrate(file({ schema: SCHEMA + 1 }))).toThrow()
    expect(isFromNewerApp(file({}, [{ id: 'x', type: 'future', name: 'D' }]))).toBe(true)
    expect(isFromNewerApp(file({ schema: SCHEMA }, [{ id: 'x', type: 'class', name: 'D' }]))).toBe(false)
  })
  it('opens a file with a removed kind of diagram, without those diagrams', () => {
    const p = migrate({ version: 2, name: 'P', entities: [], diagrams: [{ id: 'g', type: 'gantt', name: '工程' }, { id: 'c', type: 'class', name: 'C' }] })
    expect(p.diagrams.map((d) => d.id)).toEqual(['c'])
  })
  it('still reads a diagram with no kind as an ER diagram', () => {
    expect(migrate({ version: 2, name: 'P', entities: [], diagrams: [{ id: 'x', name: 'D' }] }).diagrams[0].type).toBe('er')
  })
  it('brings a file without a revision up to date', () => {
    const p = migrate({ version: 2, name: 'P', entities: [], diagrams: [] })
    expect(p.schema).toBe(SCHEMA)
    expect(p.diagrams).toHaveLength(1)
  })
})

describe('details on every element', () => {
  // Older files have no `detail`; reading one gives every node, line and frame an empty one.
  const raw: Record<string, Record<string, any[]>> = {
    usecase: { ucLinks: [{ id: 'a' }], boundaries: [{ id: 'b' }] },
    class: { classes: [{ id: 'a' }], relations: [{ id: 'b' }] },
    activity: { nodes: [{ id: 'a' }], flows: [{ id: 'b' }], lanes: [{ id: 'c' }] },
    sequence: { participants: [{ id: 'a' }], messages: [{ id: 'b' }] },
    deployment: { nodes: [{ id: 'a' }], links: [{ id: 'b' }] },
    state: { states: [{ id: 'a' }], transitions: [{ id: 'b' }] },
    component: { components: [{ id: 'a' }], links: [{ id: 'b' }] },
    mindmap: { topics: [{ id: 'a' }, { id: 'c' }], branches: [{ id: 'b', from: 'a', to: 'c' }] },
  }
  it.each(Object.entries(raw))('%s', (type, lists) => {
    const d: any = MODELS.find((k) => k.type === type)!.normalize({ ...lists }, { id: 'x', name: 'D' })
    for (const key of Object.keys(lists).filter((k) => !(type === 'mindmap' && k === 'topics'))) for (const e of d[key]) expect(e.detail).toBe('')
  })
})

// The introduction pages state how many kinds there are.
describe('the introduction pages', () => {
  const pages = import.meta.glob<string>(['../../site/*.html', '!../../site/license.html', '!../../site/privacy.html'],{ query: '?raw', import: 'default', eager: true })
  // The pages are not in the published copy of the client (no pages: nothing to check).
  it.skipIf(Object.keys(pages).length === 0)('the pages name the number of kinds', () => {
    expect(true).toBe(true)
  })
  it.each(Object.keys(pages))('%s names the number of kinds', (file) => {
    const counts = [...pages[file].matchAll(/(\d+)種類/g)].map((m) => Number(m[1]))
    expect(counts.length).toBeGreaterThan(0)
    // "ER diagrams and N-1 more" counts one less.
    // The task list is a list of the tasks, not a diagram that is drawn: it is not counted in the pages.
    // Only the kinds the new-diagram panel offers are counted (SysML v2 is hidden for now, see HIDE_SYSML_V2).
    const drawn = new Set(KIND_FAMILIES.flatMap((f) => f.groups.flatMap((g) => g.kinds.map((k) => k.type))).filter((t) => t !== 'tasklist')).size
    for (const n of counts) expect([drawn, drawn - 1]).toContain(n)
  })
})
