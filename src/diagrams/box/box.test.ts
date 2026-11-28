import { describe, expect, it } from 'vitest'
import { newProject } from '../../project'
import type { BoxDiagram, SequenceDiagram, TimingDiagram } from '../../types'
import { classModel } from '../class/def'
import { communicationConfig, communicationModel, fromSequence } from '../communication/def'
import { objectConfig, objectModel } from '../object/def'
import { overviewConfig, overviewModel } from '../overview/def'
import { packageConfig, packageModel } from '../package/def'
import { profileConfig, profileModel } from '../profile/def'
import { newMessage, newParticipant, newSequenceDiagram } from '../sequence/model'
import { toTimingPlantUML } from '../timing/export'
import { newTimingDiagram, newTimingLine, stateAt, withState } from '../timing/model'
import { boxTitle, newBoxLink, newBoxNode, parentOf, toBoxMermaid, toBoxPlantUML } from './kit'

const P = () => newProject('P')

describe('package diagram', () => {
  const outer = { ...newBoxNode(packageConfig, 1, 'package', 0, 0), name: '注文', w: 400, h: 300 }
  const inner = { ...newBoxNode(packageConfig, 2, 'package', 50, 80), name: '画面' }
  const other = { ...newBoxNode(packageConfig, 3, 'package', 600, 0), name: '共通' }
  const d: BoxDiagram = { ...packageModel.create('D'), nodes: [outer, inner, other], links: [{ ...newBoxLink(packageConfig, inner.id, other.id, 'import') }] }

  it('nests by where the boxes lie', () => {
    expect(parentOf(packageConfig, d, inner)?.id).toBe(outer.id)
    expect(parentOf(packageConfig, d, other)).toBeUndefined()
  })
  it('PlantUML nests packages and writes the word on the line', () => {
    expect(toBoxPlantUML(packageConfig, P(), d).split('\n')).toEqual(['@startuml', 'package "注文" as n1 {', '  package "画面" as n2', '}', 'package "共通" as n3', 'n2 ..> n3 : <<import>>', '@enduml'])
  })
  it('Mermaid makes a container a subgraph', () => {
    const out = toBoxMermaid(packageConfig, P(), d)
    expect(out).toContain('subgraph n1["注文"]')
    expect(out).toContain('n2 -.->|"«import»"| n3')
  })
})

describe('object diagram', () => {
  const cls = { ...classModel.create('C'), classes: [{ id: 'k', name: '注文' } as never] }
  const o = { ...newBoxNode(objectConfig, 1, 'object', 0, 0), name: '注文1', body: '合計 = 3000', link: { diagram: cls.id, element: 'k' } }
  const d: BoxDiagram = { ...objectModel.create('D'), nodes: [o] }
  const p = { ...P(), diagrams: [cls, d] }

  it('shows the class it points to, by its name now', () => {
    expect(boxTitle(objectConfig, p, o)).toBe('注文1 : 注文')
    const renamed = { ...cls, classes: [{ id: 'k', name: '受注' } as never] }
    expect(boxTitle(objectConfig, { diagrams: [renamed, d] }, o)).toBe('注文1 : 受注')
  })
  it('lets go of a class diagram that is gone', () => {
    expect(objectModel.links?.(d)).toEqual([{ diagram: cls.id, element: 'k' }])
    expect(objectModel.dropLinks?.(d, () => false).nodes[0].link).toBeUndefined()
  })
  it('writes its values in the braces', () => {
    expect(toBoxPlantUML(objectConfig, p, d)).toContain('object "注文1 : 注文" as n1 {\n  合計 = 3000\n}')
  })
})

describe('profile diagram', () => {
  it('draws the extension with a filled head', () => {
    const a = newBoxNode(profileConfig, 1, 'stereotype', 0, 0)
    const b = newBoxNode(profileConfig, 1, 'metaclass', 300, 0)
    const out = toBoxPlantUML(profileConfig, P(), { ...profileModel.create('D'), nodes: [a, b], links: [newBoxLink(profileConfig, a.id, b.id)] })
    expect(out).toContain('<<stereotype>>')
    expect(out).toContain('n1 --|> n2')
  })
})

describe('communication diagram', () => {
  const [a, b] = ['A', 'B'].map((n, i) => ({ ...newParticipant(i + 1, 'participant', i * 200), name: n }))
  const seq: SequenceDiagram = { ...newSequenceDiagram('S'), participants: [a, b], messages: [{ ...newMessage(a.id, b.id), label: '依頼' }, { ...newMessage(b.id, a.id, 'return'), label: '結果' }, { ...newMessage(b.id, b.id), label: '記録' }] }
  it('is made from a sequence diagram: one line per pair, messages in order', () => {
    const d = fromSequence(seq, communicationModel.create('D'))
    expect(d.nodes.map((n) => n.name)).toEqual(['A', 'B'])
    expect(d.links).toHaveLength(2)
    expect(d.links[0].label).toBe('1: → 依頼\n2: ← 結果')
    expect(d.links[1].from).toBe(d.links[1].to)
    expect(toBoxPlantUML(communicationConfig, P(), d)).toContain('n1 -- n2 : 1: → 依頼\\n2: ← 結果')
  })
})

describe('interaction overview diagram', () => {
  it('a frame shows the name and the first messages of its sequence diagram', () => {
    const [a] = [{ ...newParticipant(1, 'participant', 0), name: 'A' }]
    const seq: SequenceDiagram = { ...newSequenceDiagram('認証'), participants: [a], messages: [{ ...newMessage(a.id, a.id), label: '確認' }] }
    const n = { ...newBoxNode(overviewConfig, 1, 'ref', 0, 0), link: { diagram: seq.id } }
    const p = { diagrams: [seq, { ...overviewModel.create('D'), nodes: [n] }] }
    expect(boxTitle(overviewConfig, p, n)).toBe('認証')
    expect(overviewConfig.preview?.(p, n)).toEqual(['A → A: 確認'])
  })
})

describe('timing diagram', () => {
  const line = newTimingLine(1, 0, 0)
  it('stays in a state until it changes', () => {
    const l = withState(line, 3, '処理中')
    expect([0, 2, 3, 9].map((t) => stateAt(l, t))).toEqual(['待機', '待機', '処理中', '処理中'])
  })
  it('keeps no change that changes nothing', () => {
    expect(withState(line, 3, '待機').changes).toEqual([])
    expect(withState(withState(line, 3, '処理中'), 3, '待機').changes).toEqual([])
  })
  it('writes PlantUML by moments', () => {
    const l2 = newTimingLine(2, 0, 100)
    const d: TimingDiagram = { ...newTimingDiagram('D'), lines: [withState(line, 3, '処理中'), l2], messages: [{ id: 'm', detail: '', from: line.id, to: l2.id, at: 3, label: '依頼' }] }
    const out = toTimingPlantUML(P(), d)
    expect(out).toContain('robust "ライフライン1" as l1')
    expect(out).toContain('@3\nl1 is "処理中"\nl1 -> l2 : 依頼')
  })
})
