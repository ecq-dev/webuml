import { describe, expect, it } from 'vitest'
import { newProject } from '../../project'
import type { ClassDiagram } from '../../types'
import { toClassMarkdown, toClassMermaid, toClassPlantUML } from './export'
import { layoutClasses } from './layout'
import { memberLines, multProblem, newClassBox, newClassDiagram, newRelation, normalizeClassDiagram } from './model'

const sample = (): ClassDiagram => {
  const d = newClassDiagram('D')
  const user = { ...newClassBox(1, 'class', 0, 0), name: 'User', attributes: '- id: number\n+ name: string', operations: '+ save(): void' }
  const dao = { ...newClassBox(2, 'interface', 0, 0), name: 'Dao' }
  const color = { ...newClassBox(3, 'enum', 0, 0), name: 'Color', attributes: 'RED\nGREEN' }
  return {
    ...d,
    classes: [user, dao, color],
    relations: [
      { id: 'r1', detail: '', from: user.id, to: dao.id, type: 'realization', label: '', fromMult: '', toMult: '', fromRole: '', toRole: '', via: '', bend: null },
      { id: 'r2', detail: '', from: user.id, to: color.id, type: 'composition', label: 'has', fromMult: '1', toMult: '0..*', fromRole: '', toRole: '', via: '', bend: null },
    ],
  }
}

describe('class diagram', () => {
  it('lists the non-empty lines of a members text', () => {
    expect(memberLines('  - id: number \n\n+ name: string\n')).toEqual(['- id: number', '+ name: string'])
  })
  it('exports PlantUML with members, kinds and relations', () => {
    const d = sample()
    const out = toClassPlantUML(newProject('P'), d)
    expect(out).toContain('class "User" as User {')
    expect(out).toContain('  - id: number')
    expect(out).toContain('  --')
    expect(out).toContain('interface "Dao" as Dao')
    expect(out).toContain('enum "Color" as Color {')
    expect(out).toContain('User ..|> Dao')
    expect(out).toContain('User "1" *-- "0..*" Color : has')
  })
  it('exports a specification in Markdown', () => {
    const out = toClassMarkdown(newProject('P'), sample())
    expect(out).toContain('## User')
    expect(out).toContain('- `+ save(): void`')
    expect(out).toContain('| User |')
  })
  it('fills in missing fields and drops unknown kinds of an old or hand-written file', () => {
    const d = normalizeClassDiagram({ classes: [{ id: 'a', name: 'A', kind: 'weird' }], relations: [{ from: 'a', to: 'a', type: 'nope' }] }, { id: 'x', name: 'D' })
    expect(d.classes[0]).toMatchObject({ kind: 'class', attributes: '', operations: '', stereotype: '' })
    expect(d.relations[0]).toMatchObject({ type: 'association', label: '', fromMult: '', toMult: '' })
  })
})

describe('class diagram: packages, roles, generics, layout', () => {
  const base = () => {
    const d = newClassDiagram('D')
    const a = { ...newClassBox(1, 'class', 60, 60), name: 'Order', typeParams: 'T', operations: '+ {static} find(): Order' }
    const b = { ...newClassBox(2, 'class', 60, 400), name: 'Item' }
    const c = { ...newClassBox(3, 'class', 900, 60), name: 'Audit' }
    return {
      ...d,
      classes: [a, b, c],
      packages: [{ id: 'p1', detail: '', name: 'domain', x: 0, y: 0, w: 400, h: 300 }],
      relations: [{ ...newRelation(a.id, b.id, 'composition'), fromRole: 'order', toRole: 'lines', toMult: '1..*', via: c.id }],
    }
  }
  it('checks multiplicities', () => {
    for (const ok of ['', '1', '*', '0..1', '1..*', '1, 3..5']) expect(multProblem(ok)).toBe(false)
    for (const bad of ['x', '3..1', '1..', '..2', '1-2']) expect(multProblem(bad)).toBe(true)
  })
  it('fills in the new fields of an old diagram', () => {
    const d = normalizeClassDiagram({ classes: [{ id: 'a', name: 'A' }], relations: [{ id: 'r', from: 'a', to: 'a' }] }, { id: 'x', name: 'D' })
    expect(d.packages).toEqual([])
    expect(d.show).toBe('all')
    expect(d.classes[0]).toMatchObject({ typeParams: '', fold: false })
    expect(d.relations[0]).toMatchObject({ fromRole: '', toRole: '', via: '', bend: null })
  })
  it('writes packages, generics, roles and the association class in PlantUML', () => {
    const out = toClassPlantUML(newProject('P'), base())
    expect(out).toContain('package "domain" {')
    expect(out).toContain('class "Order<T>" as Order')
    expect(out).toMatch(/Order "order" \*-- "lines\\n1\.\.\*" Item/)
    expect(out).toContain('(Order, Item) .. Audit')
    // Audit lies outside the package, so it is declared after its closing brace.
    expect(out.indexOf('as Audit')).toBeGreaterThan(out.indexOf('\n}\n'))
  })
  it('writes Mermaid', () => {
    const out = toClassMermaid(newProject('P'), base())
    expect(out.startsWith('classDiagram')).toBe(true)
    expect(out).toContain('namespace domain {')
    expect(out).toContain('class Order~T~')
    expect(out).toContain('+ find(): Order$')
    expect(out).toContain('Order *-- "1..*" Item : (order / lines)')
  })
  it('lays out a hierarchy with the parent above and centred over its children', () => {
    const d = newClassDiagram('D')
    const [p, a, b] = ['P', 'A', 'B'].map((n, i) => ({ ...newClassBox(i + 1, 'class', 0, 0), name: n }))
    const out = layoutClasses({ ...d, classes: [a, b, p], relations: [newRelation(a.id, p.id, 'inheritance'), newRelation(b.id, p.id, 'inheritance')] })
    const at = (id: string) => out.classes.find((c) => c.id === id)!
    expect(at(p.id).y).toBeLessThan(at(a.id).y)
    expect(at(a.id).y).toBe(at(b.id).y)
    expect(at(a.id).x).toBeLessThan(at(b.id).x)
    expect(at(p.id).x).toBeGreaterThan(at(a.id).x)
    expect(at(p.id).x).toBeLessThan(at(b.id).x)
  })
  it('fits a package around its laid-out classes', () => {
    const d = base()
    const out = layoutClasses(d)
    const pkg = out.packages[0]
    for (const c of out.classes.filter((c) => c.name !== 'Audit')) {
      expect(c.x).toBeGreaterThanOrEqual(pkg.x)
      expect(c.y).toBeGreaterThanOrEqual(pkg.y)
    }
  })
})
