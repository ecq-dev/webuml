import { describe, expect, it } from 'vitest'
import { newProject } from '../../project'
import type { ClassDiagram, Project } from '../../types'
import { newClassDiagram, newClassBox, newRelation } from './model'
import { placeClass, projectClasses, propagateClasses, purgeClass } from './shared'

const setup = (): { p: Project; a: ClassDiagram; b: ClassDiagram; user: string; dao: string } => {
  const a = newClassDiagram('A')
  const b = newClassDiagram('B')
  const user = newClassBox(1, 'class', 0, 0)
  const dao = newClassBox(2, 'interface', 200, 0)
  a.classes = [user, dao]
  a.relations = [newRelation(user.id, dao.id, 'realization')]
  return { p: { ...newProject('P'), diagrams: [a, b] }, a, b, user: user.id, dao: dao.id }
}

describe('classes shared by class diagrams', () => {
  it('lists each class once, with the diagrams it lies on', () => {
    const { p, user } = setup()
    const placed = placeClass(p, p.diagrams[1].id, user, { x: 40, y: 40 })
    const all = projectClasses(placed)
    expect(all).toHaveLength(2)
    expect(all.find((c) => c.box.id === user)!.diagrams).toHaveLength(2)
  })
  it('places a class on another diagram at a spot, once only', () => {
    const { p, b, user } = setup()
    const once = placeClass(p, b.id, user, { x: 40, y: 60 })
    expect((once.diagrams[1] as ClassDiagram).classes[0]).toMatchObject({ id: user, x: 40, y: 60 })
    expect(placeClass(once, b.id, user, { x: 0, y: 0 })).toBe(once)
  })
  it('keeps what is edited in a class the same on every diagram, but not where it lies', () => {
    const { p, a, b, user } = setup()
    const two = placeClass(p, b.id, user, { x: 500, y: 500 })
    const edited: Project = { ...two, diagrams: [{ ...a, classes: a.classes.map((c) => (c.id === user ? { ...c, name: 'Account', attributes: '+id: int', x: 10 } : c)) }, two.diagrams[1]] }
    const out = propagateClasses(two, edited)
    const inB = (out.diagrams[1] as ClassDiagram).classes[0]
    expect(inB).toMatchObject({ name: 'Account', attributes: '+id: int', x: 500, y: 500 })
    expect(propagateClasses(two, two)).toBe(two)
  })
  it('removes a class from every diagram with its relations', () => {
    const { p, b, user, dao } = setup()
    const two = placeClass(p, b.id, user, { x: 0, y: 0 })
    const out = purgeClass(two, user)
    for (const d of out.diagrams as ClassDiagram[]) expect(d.classes.some((c) => c.id === user)).toBe(false)
    expect((out.diagrams[0] as ClassDiagram).classes.map((c) => c.id)).toEqual([dao])
    expect((out.diagrams[0] as ClassDiagram).relations).toEqual([])
  })
})
