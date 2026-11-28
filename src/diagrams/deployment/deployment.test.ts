import { describe, expect, it } from 'vitest'
import { newProject } from '../../project'
import type { DeploymentDiagram } from '../../types'
import { toDeploymentMarkdown, toDeploymentPlantUML } from './export'
import { newDeployLink, newDeployNode, newDeploymentDiagram, normalizeDeploymentDiagram } from './model'

const sample = (): DeploymentDiagram => {
  const web = { ...newDeployNode(1, 'node', 0, 0), name: 'Web', attributes: 'ip: 10.0.0.1', artifacts: 'app.war\nnginx.conf' }
  const db = { ...newDeployNode(1, 'database', 0, 0), name: 'DB' }
  return { ...newDeploymentDiagram('D'), nodes: [web, db], links: [{ ...newDeployLink(web.id, db.id), label: 'JDBC' }] }
}

describe('deployment diagram', () => {
  it('exports PlantUML with the artifacts inside their node and the links', () => {
    const out = toDeploymentPlantUML(newProject('P'), sample())
    expect(out).toContain('node "Web" as n1 {')
    expect(out).toContain('  artifact "app.war"')
    expect(out).toContain('database "DB" <<database>> as n2')
    expect(out).toContain('n1 -- n2 : JDBC')
    expect(out).toContain('note bottom of n1\n  ip: 10.0.0.1\nend note')
  })
  it('lists each node with what is deployed and what it is linked to', () => {
    expect(toDeploymentMarkdown(newProject('P'), sample())).toContain('| Web | ノード | ip: 10.0.0.1 | app.war<br>nginx.conf | DB (JDBC) |')
  })
  it('fills in missing fields', () => {
    const d = normalizeDeploymentDiagram({ nodes: [{ id: 'a', kind: 'x' }], links: [{ from: 'a', to: 'a' }] }, { id: 'x', name: 'D' })
    expect(d.nodes[0]).toMatchObject({ kind: 'node', attributes: '', artifacts: '' })
    expect(d.links[0]).toMatchObject({ type: 'communication', label: '' })
  })
  it('nests a node inside the container that holds it', () => {
    const d = sample()
    d.nodes[0] = { ...d.nodes[0], x: 0, y: 0, w: 400, h: 300 }
    d.nodes[1] = { ...d.nodes[1], x: 1000 }
    const app = { ...newDeployNode(2, 'environment', 50, 100), name: 'Tomcat' }
    d.nodes.push(app)
    const out = toDeploymentPlantUML(newProject('P'), d)
    expect(out).toMatch(/node "Web" as n1 \{\n  artifact "app.war"\n  artifact "nginx.conf"\n  node "Tomcat" <<execution environment>> as n3\n\}/)
    expect(toDeploymentMarkdown(newProject('P'), d)).toContain('| Tomcat | Web |')
  })
})
