import { describe, expect, it } from 'vitest'
import type { BoxDiagram } from '../../types'
import { newBoxLink, newBoxNode, parentOf, type BoxConfig } from '../box/kit'
import { sysmlActionConfig, sysmlActionModel, sysmlInterconnectConfig, sysmlInterconnectModel, sysmlRequirementConfig, sysmlRequirementModel, sysmlStateConfig, sysmlStateModel, sysmlStructureConfig, sysmlStructureModel } from './def'
import { parseStatements } from './parse'
import { toActionText, toInterconnectText, toRequirementText, toStateText, toStructureText } from './text'

const node = (c: BoxConfig, kind: string, name: string, o: Partial<BoxDiagram['nodes'][number]> = {}) => ({ ...newBoxNode(c, 1, kind, 0, 0), name, ...o })

const requirement = () => {
  const c = sysmlRequirementConfig
  const parent = node(c, 'requirement', 'massLimit', { stereotype: 'REQ-1', body: '2000kg 以下' })
  const child = node(c, 'requirement', 'tank')
  const part = node(c, 'part', 'vehicle : Vehicle')
  const test = node(c, 'verification', 'massTest')
  const d: BoxDiagram = { ...sysmlRequirementModel.create('要求'), nodes: [parent, child, part, test], links: [newBoxLink(c, parent.id, child.id, 'contain'), newBoxLink(c, part.id, child.id, 'satisfy'), newBoxLink(c, test.id, parent.id, 'verify'), { ...newBoxLink(c, child.id, parent.id, 'derive'), label: 'half' }] }
  return { c, d, model: sysmlRequirementModel, text: toRequirementText }
}
const structure = () => {
  const c = sysmlStructureConfig
  const pkg = node(c, 'package', '車両', { x: 0, y: 0, w: 900, h: 600 })
  const vehicle = node(c, 'partdef', 'Vehicle', { body: 'mass : Real', x: 50, y: 100 })
  const car = node(c, 'partdef', 'Car', { x: 300, y: 100 })
  const engine = node(c, 'partdef', 'Engine', { x: 550, y: 100 })
  const usage = node(c, 'part', 'myCar', { x: 50, y: 300 })
  const d: BoxDiagram = {
    ...sysmlStructureModel.create('S'),
    nodes: [pkg, vehicle, car, engine, usage],
    links: [{ ...newBoxLink(c, vehicle.id, engine.id, 'composition'), toEnd: '1..2' }, newBoxLink(c, car.id, vehicle.id, 'specializes'), newBoxLink(c, usage.id, car.id, 'typing')],
  }
  return { c, d, model: sysmlStructureModel, text: toStructureText }
}
const interconnect = () => {
  const c = sysmlInterconnectConfig
  const whole = node(c, 'part', 'vehicle', { w: 800, h: 500 })
  const a = node(c, 'part', 'tank : Tank', { x: 50, y: 100, w: 200, h: 200 })
  const ap = node(c, 'port', 'out', { x: 100, y: 150 })
  const b = node(c, 'part', 'engine', { x: 400, y: 100, w: 200, h: 200 })
  const bp = node(c, 'port', 'fuelIn', { x: 450, y: 150 })
  const d: BoxDiagram = { ...sysmlInterconnectModel.create('I'), nodes: [whole, a, ap, b, bp], links: [newBoxLink(c, ap.id, bp.id, 'connect'), { ...newBoxLink(c, ap.id, bp.id, 'flow'), label: 'fuel' }, newBoxLink(c, ap.id, bp.id, 'interface')] }
  return { c, d, model: sysmlInterconnectModel, text: toInterconnectText }
}
const action = () => {
  const c = sysmlActionConfig
  const s = node(c, 'start', '')
  const a = node(c, 'action', 'pump', { body: '燃料を送る' })
  const q = node(c, 'decide', 'check')
  const e = node(c, 'done', '')
  const d: BoxDiagram = { ...sysmlActionModel.create('A'), nodes: [s, a, q, e], links: [newBoxLink(c, s.id, a.id), newBoxLink(c, a.id, q.id), { ...newBoxLink(c, q.id, a.id), label: 'level < 10' }, { ...newBoxLink(c, q.id, e.id), label: '満タン' }] }
  return { c, d, model: sysmlActionModel, text: toActionText }
}
const state = () => {
  const c = sysmlStateConfig
  const entry = node(c, 'entry', '', { x: 900, y: 900 })
  const off = node(c, 'state', 'off', { x: 0, y: 900, body: 'entry / 初期化' })
  const on = node(c, 'state', 'on', { x: 300, y: 900 })
  const end = node(c, 'final', '', { x: 600, y: 900 })
  const d: BoxDiagram = { ...sysmlStateModel.create('S'), nodes: [entry, off, on, end], links: [newBoxLink(c, entry.id, off.id), { ...newBoxLink(c, off.id, on.id), label: 'start [ready] / log' }, newBoxLink(c, on.id, end.id)] }
  return { c, d, model: sysmlStateModel, text: toStateText }
}
const nested = () => {
  const c = sysmlStateConfig
  const run = node(c, 'state', 'running', { x: 0, y: 0, w: 500, h: 300 })
  const fast = node(c, 'state', 'fast', { x: 40, y: 80 })
  const slow = node(c, 'state', 'slow', { x: 260, y: 80 })
  const d: BoxDiagram = { ...sysmlStateModel.create('N'), nodes: [run, fast, slow], links: [{ ...newBoxLink(c, fast.id, slow.id), label: 'brake' }] }
  return { c, d, model: sysmlStateModel, text: toStateText }
}

const cases = { requirement, structure, interconnect, action, state, nested }

describe('reading the notation', () => {
  it('reads statements, bodies, notes and doc comments', () => {
    const { stmts, problems } = parseStatements("package P {\n  // derive\n  dependency from a to b;\n  requirement r {\n    doc /* text */\n    part x;\n  }\n}")
    expect(problems).toEqual([])
    const body = stmts[0].body!
    expect(body[0].note).toBe('derive')
    expect(body[1].body!.map((s) => s.head[0].v)).toEqual(['doc', 'part'])
  })
  it('reports what is not closed', () => {
    expect(parseStatements('package P {').problems.some((p) => p.severity === 'error')).toBe(true)
    expect(parseStatements("part 'a;").problems.some((p) => p.severity === 'error')).toBe(true)
  })
})

describe.each(Object.entries(cases))('%s: text and diagram agree', (_, make) => {
  const { c, d, model, text } = make()
  const written = text(c, d)
  it('a text that has not been edited changes nothing', () => {
    const r = model.code!.apply(d, written)
    expect(r.problems).toEqual([])
    expect(r.changed).toBe(false)
  })
  it('the whole diagram can be built again from its text', () => {
    const r = model.code!.apply({ ...model.create(d.name), id: d.id }, written)
    expect(r.problems.filter((p) => p.severity === 'error')).toEqual([])
    expect(text(c, r.diagram)).toBe(written)
  })
})

describe('edits to the text', () => {
  it('a part added in the text appears below the others, one removed goes with its lines', () => {
    const { c, d, model, text } = interconnect()
    const written = text(c, d)
    const added = model.code!.apply(d, written.replace('  part engine {', '  part pump {\n  }\n  part engine {'))
    expect(added.diagram.nodes.map((n) => n.name)).toContain('pump')
    const pump = added.diagram.nodes.find((n) => n.name === 'pump')!
    expect(parentOf(c, added.diagram, pump)?.name).toBe('vehicle')
    // Positions of the others stay.
    expect(added.diagram.nodes.find((n) => n.name === 'engine')).toMatchObject({ x: 400, y: 100 })
    const lost = model.code!.apply(d, written.replace(/\n\s*flow fuel from [^\n]*/, ''))
    expect(lost.diagram.links.map((l) => l.type)).toEqual(['connect', 'interface'])
  })
  it('a renamed element keeps its place, its id and its lines', () => {
    const { c, d, model, text } = action()
    const r = model.code!.apply(d, text(c, d).replace(/pump/g, 'feed'))
    const was = d.nodes.find((n) => n.name === 'pump')!
    const now = r.diagram.nodes.find((n) => n.id === was.id)!
    expect(now.name).toBe('feed')
    expect(r.diagram.links).toHaveLength(d.links.length)
    expect(r.diagram.nodes).toHaveLength(d.nodes.length)
  })
  it('a transition changed in the text changes its label', () => {
    const { c, d, model, text } = state()
    const r = model.code!.apply(d, text(c, d).replace('accept start if ready do log', 'accept go'))
    expect(r.diagram.links.map((l) => l.label)).toContain('go')
  })
  it('a text with an error leaves the diagram alone and says where', () => {
    const { c, d, model, text } = state()
    const bad = text(c, d).replace(/}\s*$/, '')
    const r = model.code!.apply(d, bad)
    expect(r.diagram).toBe(d)
    expect(r.problems.some((p) => p.severity === 'error')).toBe(true)
  })
  it('what the text does not know is warned about, not lost from the diagram', () => {
    const { c, d, model, text } = structure()
    const r = model.code!.apply(d, text(c, d).replace(/\n}$/, '\n  import ISQ::*;\n}'))
    expect(r.problems.some((p) => p.severity === 'warning')).toBe(true)
    expect(r.diagram.nodes).toHaveLength(d.nodes.length)
  })
  it('names in the text that the diagram does not have, in a requirement view, make new elements', () => {
    const { c, d, model, text } = requirement()
    const r = model.code!.apply(d, text(c, d).replace('  part vehicle : Vehicle;', '  part vehicle : Vehicle;\n  part wheel;'))
    expect(r.diagram.nodes.some((n) => n.name === 'wheel' && n.kind === 'part')).toBe(true)
  })
})
