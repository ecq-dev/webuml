import { describe, expect, it } from 'vitest'
import type { BoxDiagram } from '../../types'
import { newBoxLink, newBoxNode, type BoxConfig } from '../box/kit'
import { sysmlActionConfig, sysmlActionModel, sysmlInterconnectConfig, sysmlInterconnectModel, sysmlRequirementConfig, sysmlRequirementModel, sysmlStateConfig, sysmlStateModel, sysmlStructureConfig, sysmlStructureModel } from './def'
import { splitTransition, splitTyped, sysmlName, toActionText, toInterconnectText, toRequirementText, toStateText, toStructureText } from './text'

const node = (c: BoxConfig, kind: string, name: string, o: Partial<BoxDiagram['nodes'][number]> = {}) => ({ ...newBoxNode(c, 1, kind, 0, 0), name, ...o })

describe('names', () => {
  it('quotes what is not a plain identifier', () => {
    expect(sysmlName('Vehicle')).toBe('Vehicle')
    expect(sysmlName('車両')).toBe("'車両'")
    expect(sysmlName('part')).toBe("'part'")
    expect(sysmlName("a'b")).toBe("'a\\'b'")
  })
  it('splits a name and its type, in half and full width', () => {
    expect(splitTyped('engine : Engine')).toEqual({ name: 'engine', type: 'Engine' })
    expect(splitTyped('車両:Vehicle')).toEqual({ name: '車両', type: 'Vehicle' })
    expect(splitTyped('Engine')).toEqual({ name: 'Engine', type: '' })
  })
  it('splits a transition label', () => {
    expect(splitTransition('start [ok] / log')).toEqual({ event: 'start', guard: 'ok', action: 'log' })
    expect(splitTransition('[ok]')).toEqual({ event: '', guard: 'ok', action: '' })
    expect(splitTransition('')).toEqual({ event: '', guard: '', action: '' })
  })
})

describe('requirement view', () => {
  const c = sysmlRequirementConfig
  const parent = node(c, 'requirement', 'massLimit', { stereotype: 'REQ-1', body: '2000kg 以下' })
  const child = node(c, 'requirement', 'tank')
  const part = node(c, 'part', 'vehicle : Vehicle')
  const test = node(c, 'verification', 'massTest')
  const d: BoxDiagram = { ...sysmlRequirementModel.create('要求'), nodes: [parent, child, part, test], links: [newBoxLink(c, parent.id, child.id, 'contain'), newBoxLink(c, part.id, child.id, 'satisfy'), newBoxLink(c, test.id, parent.id, 'verify'), newBoxLink(c, child.id, parent.id, 'derive')] }
  const out = toRequirementText(c, d)
  it('nests and documents requirements, with their ID', () => {
    expect(out).toContain("package '要求' {")
    expect(out).toContain("requirement <'REQ-1'> massLimit {")
    expect(out).toContain('doc /* 2000kg 以下 */')
    expect(out).toContain('    requirement tank;')
    expect(out.match(/requirement tank/g)).toHaveLength(1)
  })
  it('writes satisfy by the way to a nested requirement', () => {
    expect(out).toContain('satisfy massLimit::tank by vehicle;')
    expect(out).toContain('part vehicle : Vehicle;')
  })
  it('writes verify in the objective, and the rest as dependencies', () => {
    expect(out).toContain('verify massLimit;')
    expect(out).toContain('// derive\n  dependency from massLimit::tank to massLimit;')
  })
})

describe('structure view', () => {
  const c = sysmlStructureConfig
  const vehicle = node(c, 'partdef', 'Vehicle', { body: 'mass : Real' })
  const car = node(c, 'partdef', 'Car')
  const engine = node(c, 'partdef', 'Engine')
  const usage = node(c, 'part', 'myCar')
  const link = { ...newBoxLink(c, vehicle.id, engine.id, 'composition'), toEnd: '1..2' }
  const d: BoxDiagram = { ...sysmlStructureModel.create('S'), nodes: [vehicle, car, engine, usage], links: [link, newBoxLink(c, car.id, vehicle.id, 'specializes'), newBoxLink(c, usage.id, car.id, 'typing')] }
  const out = toStructureText(c, d)
  it('writes attributes and a usage of the part inside the whole', () => {
    expect(out).toContain('part def Vehicle {')
    expect(out).toContain('attribute mass : Real;')
    expect(out).toContain('part engine : Engine [1..2];')
  })
  it('writes specialization and typing', () => {
    expect(out).toContain('part def Car :> Vehicle;')
    expect(out).toContain('part myCar : Car;')
  })
  it('a usage that is a part of something is written only there', () => {
    const inner = node(c, 'part', 'wheel')
    const whole = node(c, 'part', 'body')
    const text = toStructureText(c, { ...d, nodes: [inner, whole], links: [newBoxLink(c, whole.id, inner.id, 'composition')] })
    expect(text.match(/part wheel/g)).toHaveLength(1)
    expect(text).toContain('part body {\n    part wheel;')
  })
})

describe('interconnection view', () => {
  const c = sysmlInterconnectConfig
  const whole = { ...newBoxNode(c, 1, 'part', 0, 0), name: 'vehicle', w: 800, h: 500 }
  const a = { ...newBoxNode(c, 1, 'part', 50, 100), name: 'tank : Tank', w: 200, h: 200 }
  const ap = { ...newBoxNode(c, 1, 'port', 100, 150), name: 'out' }
  const b = { ...newBoxNode(c, 1, 'part', 400, 100), name: 'engine', w: 200, h: 200 }
  const bp = { ...newBoxNode(c, 1, 'port', 450, 150), name: 'fuelIn' }
  const d: BoxDiagram = { ...sysmlInterconnectModel.create('I'), nodes: [whole, a, ap, b, bp], links: [newBoxLink(c, ap.id, bp.id, 'connect'), { ...newBoxLink(c, ap.id, bp.id, 'flow'), label: 'fuel' }, newBoxLink(c, ap.id, bp.id, 'interface')] }
  const out = toInterconnectText(c, d)
  it('nests parts and ports as they lie', () => {
    expect(out).toContain('part tank : Tank {')
    expect(out).toContain("port 'out';")
  })
  it('connects by the way down from the top', () => {
    expect(out).toContain("connection connect vehicle.tank.'out' to vehicle.engine.fuelIn;")
    expect(out).toContain("flow fuel from vehicle.tank.'out' to vehicle.engine.fuelIn;")
    expect(out).toContain("interface connect vehicle.tank.'out' to vehicle.engine.fuelIn;")
  })
})

describe('action flow view', () => {
  const c = sysmlActionConfig
  const s = node(c, 'start', '')
  const a = node(c, 'action', 'pump')
  const q = node(c, 'decide', 'check')
  const e = node(c, 'done', '')
  const d: BoxDiagram = { ...sysmlActionModel.create('A'), nodes: [s, a, q, e], links: [newBoxLink(c, s.id, a.id), newBoxLink(c, a.id, q.id), { ...newBoxLink(c, q.id, a.id), label: 'level < 10' }, { ...newBoxLink(c, q.id, e.id), label: '満タン' }] }
  const out = toActionText(c, d)
  it('declares the steps and writes the order', () => {
    expect(out).toContain('action pump;')
    expect(out).toContain('decide check;')
    expect(out).toContain('first start then pump;')
    expect(out).toContain('first check if level < 10 then pump;')
    expect(out).toContain("first check if '満タン' then done;")
    expect(out).not.toContain('action start')
  })
})

describe('state transition view', () => {
  const c = sysmlStateConfig
  const entry = { ...newBoxNode(c, 1, 'entry', 900, 900), name: '' }
  const off = { ...newBoxNode(c, 1, 'state', 0, 900), name: 'off', body: 'entry / 初期化' }
  const on = { ...newBoxNode(c, 1, 'state', 300, 900), name: 'on' }
  const end = { ...newBoxNode(c, 1, 'final', 600, 900), name: '' }
  const d: BoxDiagram = { ...sysmlStateModel.create('S'), nodes: [entry, off, on, end], links: [newBoxLink(c, entry.id, off.id), { ...newBoxLink(c, off.id, on.id), label: 'start [ready] / log' }, newBoxLink(c, on.id, end.id)] }
  const out = toStateText(c, d)
  it('writes the entry, states and transitions', () => {
    expect(out).toContain('entry;\n    then off;')
    expect(out).toContain("entry action '初期化';")
    expect(out).toContain('transition first off accept start if ready do log then on;')
    expect(out).toContain('transition first on then done;')
  })
})
