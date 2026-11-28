import type { ActivityDiagram, ActivityNode, Project } from '../../types'
import { tr } from '../../i18n'
import { oneLine } from '../../board/text'
import { KIND_NAME, laneOf } from './model'

const q = (s: string) => oneLine(s).replace(/"/g, "'")

const SIZE = { width: 140, height: 44 }

// The swimlane a node is in, by its place (the board keeps no link; a node belongs to the band that holds it).
const laneName = (d: ActivityDiagram, n: ActivityNode) => laneOf(d.lanes, n, SIZE)

// Mermaid flowchart: the diagram's graph as it is (nodes and flows); each swimlane becomes a subgraph.
export function toActivityMermaid(_p: Project, d: ActivityDiagram): string {
  const id = new Map(d.nodes.map((n, i) => [n.id, `n${i + 1}`]))
  const shape = (n: ActivityNode) => {
    const a = id.get(n.id)
    const text = q(n.label)
    switch (n.kind) {
      case 'start':
        return `${a}(["${tr('開始')}"])`
      case 'end':
        return `${a}(["${tr('終了')}"])`
      case 'object':
        return `${a}[/"${n.stereotype ? `«${q(n.stereotype)}» ` : ''}${text || KIND_NAME('object')}${n.state ? ` [${q(n.state)}]` : ''}"/]`
      case 'decision':
        return `${a}{"${text || ' '}"}`
      case 'bar':
        return `${a}[["${tr('並行')}"]]`
      default:
        return `${a}["${text || ' '}"]`
    }
  }
  const out = ['flowchart TD']
  // Lanes left to right, so the subgraphs come in the order they lie.
  const lanes = [...d.lanes].sort((a, b) => a.x - b.x)
  lanes.forEach((l, i) => {
    out.push(`  subgraph l${i + 1}["${q(l.name) || ' '}"]`)
    for (const n of d.nodes) if (laneName(d, n)?.id === l.id) out.push(`    ${shape(n)}`)
    out.push('  end')
  })
  for (const n of d.nodes) if (!laneName(d, n)) out.push(`  ${shape(n)}`)
  for (const f of d.flows) {
    const a = id.get(f.from)
    const b = id.get(f.to)
    if (a && b) out.push(f.guard.trim() ? `  ${a} -->|"${q(f.guard)}"| ${b}` : `  ${a} --> ${b}`)
  }
  return out.join('\n')
}

// Every node with the places it leads to (and the swimlane it is in, when the diagram has any).
export function toActivityMarkdown(_p: Project, d: ActivityDiagram): string {
  const label = (id: string) => {
    const n = d.nodes.find((x) => x.id === id)
    return n ? q(n.label) || KIND_NAME(n.kind) : ''
  }
  const lanes = d.lanes.length > 0
  const details = d.nodes.some((n) => n.detail.trim())
  const out = [
    tr('# アクティビティ: {name}', { name: d.name }),
    '',
    (lanes ? tr('| 担当 | 種類 | 内容 | 次 |') : tr('| 種類 | 内容 | 次 |')) + (details ? tr(' 詳細 |') : ''),
    (lanes ? '| --- | --- | --- | --- |' : '| --- | --- | --- |') + (details ? ' --- |' : ''),
  ]
  for (const n of d.nodes) {
    const next = d.flows.filter((f) => f.from === n.id).map((f) => `${f.guard.trim() ? `[${q(f.guard)}] ` : ''}${label(f.to)}`)
    const text = n.kind === 'object' ? `${n.stereotype ? `«${q(n.stereotype)}» ` : ''}${q(n.label)}${n.state ? ` [${q(n.state)}]` : ''}` : q(n.label)
    out.push(`| ${lanes ? `${q(laneName(d, n)?.name ?? '')} | ` : ''}${KIND_NAME(n.kind)} | ${text} | ${next.join('<br>')} |${details ? ` ${q(n.detail)} |` : ''}`)
  }
  return out.join('\n')
}
