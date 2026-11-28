import type { DeployNode, DeploymentDiagram, Project } from '../../types'
import { tr } from '../../i18n'
import { containerOf } from '../../board/containment'
import { oneLine } from '../../board/text'
import { artifactLines, KIND_NAME, kindStereotype, NODE_SIZE } from './model'

const q = (s: string) => oneLine(s).replace(/"/g, "'")

// The smallest container that holds the node's centre (a node is "inside" a container by where it lies).
export const parentOf = (d: DeploymentDiagram, n: DeployNode) => containerOf(d.nodes, n, NODE_SIZE)

// PlantUML deployment diagram: nodes nested as they lie, each with the artifacts inside it, then the links.
export function toDeploymentPlantUML(_p: Project, d: DeploymentDiagram): string {
  const id = new Map(d.nodes.map((n, i) => [n.id, `n${i + 1}`]))
  const parent = new Map(d.nodes.map((n) => [n.id, parentOf(d, n)?.id]))
  const out = ['@startuml']
  const put = (n: DeployNode, depth: number) => {
    const pad = '  '.repeat(depth)
    const st = [kindStereotype(n.kind), n.stereotype.trim()].filter(Boolean).map((x) => ` <<${q(x)}>>`).join('')
    const head = `${pad}${n.kind === 'database' ? 'database' : n.kind === 'component' ? 'component' : 'node'} "${q(n.name) || ' '}"${st} as ${id.get(n.id)}`
    const arts = n.kind === 'database' ? [] : artifactLines(n.artifacts)
    const attrs = artifactLines(n.attributes)
    const kids = d.nodes.filter((c) => parent.get(c.id) === n.id)
    // PlantUML nodes have no attribute list, so the attributes go in a note beside the node.
    const note = attrs.length ? [`${pad}note bottom of ${id.get(n.id)}`, ...attrs.map((a) => `${pad}  ${q(a)}`), `${pad}end note`] : []
    if (!arts.length && !kids.length) out.push(head, ...note)
    else {
      out.push(`${head} {`, ...arts.map((a) => `${pad}  artifact "${q(a)}"`))
      kids.forEach((c) => put(c, depth + 1))
      out.push(`${pad}}`, ...note)
    }
  }
  d.nodes.filter((n) => !parent.get(n.id)).forEach((n) => put(n, 0))
  for (const l of d.links) {
    const a = id.get(l.from)
    const b = id.get(l.to)
    if (a && b) out.push(`${a} ${l.type === 'dependency' ? '..>' : '--'} ${b}${l.label.trim() ? ` : ${q(l.label)}` : ''}`)
  }
  out.push('@enduml')
  return out.join('\n')
}

// Every node with what is deployed on it and what it is linked to (and the container it is in, when there are any).
export function toDeploymentMarkdown(_p: Project, d: DeploymentDiagram): string {
  const name = (id: string) => {
    const n = d.nodes.find((x) => x.id === id)
    return n ? q(n.name) : ''
  }
  const nested = d.nodes.some((n) => n.w > 0)
  const out = [tr('# 配置: {name}', { name: d.name }), '', nested ? tr('| ノード | 所属 | 種類 | 属性 | 配置する物 | 接続先 |') : tr('| ノード | 種類 | 属性 | 配置する物 | 接続先 |'), nested ? '| --- | --- | --- | --- | --- | --- |' : '| --- | --- | --- | --- | --- |']
  for (const n of d.nodes) {
    const to = d.links.filter((l) => l.from === n.id || l.to === n.id).map((l) => `${name(l.from === n.id ? l.to : l.from)}${l.label.trim() ? ` (${q(l.label)})` : ''}`)
    out.push(`| ${q(n.name)} | ${nested ? `${q(parentOf(d, n)?.name ?? '')} | ` : ''}${KIND_NAME(n.kind)} | ${artifactLines(n.attributes).map(q).join('<br>')} | ${artifactLines(n.artifacts).map(q).join('<br>')} | ${to.join('<br>')} |`)
  }
  return out.join('\n')
}
