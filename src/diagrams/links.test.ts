import { describe, expect, it } from 'vitest'
import { migrate, newProject } from '../project'
import { newClassDiagram } from './class/model'
import { linkChoices, linkName, pruneLinks, referrers, removeDiagram } from './links'
import { fragmentTitle, newMessage, newParticipant, newSequenceDiagram } from './sequence/model'
import type { SequenceDiagram } from '../types'

const a0 = newParticipant(1, 'participant', 0)
const m = newMessage(a0.id, a0.id)
const main = (target: string): SequenceDiagram => ({
  ...newSequenceDiagram('main'),
  participants: [a0],
  messages: [m],
  fragments: [{ id: 'f', op: 'ref', start: m.id, end: m.id, operands: [{ guard: '認証' }], diagram: target }],
})
const setup = () => {
  const target = newSequenceDiagram('認証')
  return { target, p: { ...newProject('P'), diagrams: [main(target.id), target] } }
}

describe('link objects', () => {
  it('goes when the diagram it leads to is deleted; one not yet pointed anywhere stays', () => {
    const { p, target } = setup()
    const withLinks = {
      ...p,
      diagrams: p.diagrams.map((d, i) =>
        i === 0
          ? {
              ...d,
              notes: [
                { id: 'a', x: 0, y: 0, text: '', targets: [], link: target.id },
                { id: 'b', x: 0, y: 0, text: '', targets: [], link: '' },
                { id: 'c', x: 0, y: 0, text: 'メモ', targets: [] },
              ],
            }
          : d,
      ),
    }
    const left = removeDiagram(withLinks, target.id).diagrams[0].notes.map((n) => n.id)
    expect(left).toEqual(['b', 'c'])
  })
})

describe('links between diagrams', () => {
  it('follows a rename: the name comes from the diagram itself', () => {
    const { p, target } = setup()
    const renamed = { ...p, diagrams: p.diagrams.map((d) => (d.id === target.id ? { ...d, name: 'ログイン' } : d)) }
    expect(fragmentTitle(renamed, (renamed.diagrams[0] as SequenceDiagram).fragments[0])).toBe('ログイン')
  })
  it('lists who points to a diagram', () => {
    const { p, target } = setup()
    expect(referrers(p, target.id).map((d) => d.name)).toEqual(['main'])
    expect(referrers(p, p.diagrams[0].id)).toEqual([])
  })
  it('lets go when the target is deleted, and the frame keeps its last name', () => {
    const { p, target } = setup()
    const f = (removeDiagram(p, target.id).diagrams[0] as SequenceDiagram).fragments[0]
    expect(f.diagram).toBeUndefined()
    expect(f.operands[0].guard).toBe('認証')
  })
  it('keeps a live link through saving and opening, and drops a dangling one', () => {
    const { p, target } = setup()
    const open = migrate(JSON.parse(JSON.stringify(p)))
    expect((open.diagrams[0] as SequenceDiagram).fragments[0].diagram).toBe(target.id)
    const broken = migrate(JSON.parse(JSON.stringify({ ...p, diagrams: [p.diagrams[0]] })))
    expect((broken.diagrams[0] as SequenceDiagram).fragments[0].diagram).toBeUndefined()
  })
  it('returns the same project when nothing is to be dropped', () => {
    const { p } = setup()
    expect(pruneLinks(p)).toBe(p)
  })
  it('points to an element of a diagram', () => {
    const c = newClassDiagram('C')
    const d = { ...c, classes: [{ id: 'k', name: '注文' } as (typeof c.classes)[number]] }
    expect(linkName({ diagrams: [d] }, { diagram: d.id, element: 'k' })).toBe('注文')
    expect(linkName({ diagrams: [d] }, { diagram: d.id, element: 'gone' })).toBeUndefined()
    expect(linkName({ diagrams: [d] }, { diagram: 'gone' })).toBeUndefined()
  })
  it('offers diagrams of the given kinds, without the one itself', () => {
    const { p, target } = setup()
    expect(linkChoices(p, ['sequence'], p.diagrams[0].id).map((d) => d.id)).toEqual([target.id])
    expect(linkChoices(p, ['class'])).toEqual([])
  })
})
