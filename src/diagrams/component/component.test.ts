import { describe, expect, it } from 'vitest'
import { newProject } from '../../project'
import type { ComponentDiagram } from '../../types'
import { toComponentMarkdown, toComponentPlantUML } from './export'
import { newCompLink, newCompNode, newComponentDiagram, normalizeComponentDiagram } from './model'

const sample = (): ComponentDiagram => {
  const shop = { ...newCompNode(1, 'component', 0, 0), name: 'Shop' }
  const pay = { ...newCompNode(2, 'component', 400, 0), name: 'Payment' }
  const api = { ...newCompNode(1, 'interface', 200, 0), name: 'IPay' }
  return { ...newComponentDiagram('D'), components: [shop, pay, api], links: [newCompLink(pay.id, api.id, 'provides'), newCompLink(shop.id, api.id, 'requires')] }
}

describe('component diagram', () => {
  it('exports PlantUML with components, interfaces and links', () => {
    const out = toComponentPlantUML(newProject('P'), sample())
    expect(out).toContain('component "Shop" as c1')
    expect(out).toContain('interface "IPay" as c3')
    expect(out).toContain('c2 -- c3')
    expect(out).toContain('c1 ..> c3 : requires')
  })
  it('nests a component inside the sized component that holds it', () => {
    const d = sample()
    d.components[0] = { ...d.components[0], w: 300, h: 200 }
    d.components[1] = { ...d.components[1], x: 40, y: 60 }
    d.components[2] = { ...d.components[2], x: 1000 }
    expect(toComponentPlantUML(newProject('P'), d)).toMatch(/component "Shop" as c1 \{\n  component "Payment" as c2\n\}/)
    expect(toComponentMarkdown(newProject('P'), d)).toContain('| Payment | コンポーネント | Shop |')
  })
  it('fills in missing fields', () => {
    const d = normalizeComponentDiagram({ components: [{ id: 'a', kind: 'x' }], links: [{ from: 'a', to: 'a', type: 'y' }] }, { id: 'x', name: 'D' })
    expect(d.components[0]).toMatchObject({ kind: 'component', stereotype: '', w: 0 })
    expect(d.links[0]).toMatchObject({ type: 'dependency', label: '' })
  })
})
