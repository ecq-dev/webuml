import type { ComponentDiagram, CompNode, Project } from '../../types'
import { tr } from '../../i18n'
import { containerOf } from '../../board/containment'
import { oneLine } from '../../board/text'
import { KIND_NAME, LINK_NAME, NODE_SIZE } from './model'

const q = (s: string) => oneLine(s).replace(/"/g, "'")

// The smallest sized component that holds the node's centre: the component it is a part of.
export const parentOf = (d: ComponentDiagram, n: CompNode) => containerOf(d.components, n, NODE_SIZE, (c) => c.kind === 'component')

// PlantUML component diagram: components nested as they lie, interfaces, then the links.
export function toComponentPlantUML(_p: Project, d: ComponentDiagram): string {
  const id = new Map(d.components.map((c, i) => [c.id, `c${i + 1}`]))
  const parent = new Map(d.components.map((c) => [c.id, parentOf(d, c)?.id]))
  const out = ['@startuml']
  const put = (c: CompNode, depth: number) => {
    const pad = '  '.repeat(depth)
    const st = c.stereotype.trim() ? ` <<${q(c.stereotype)}>>` : ''
    const head = `${pad}${c.kind === 'interface' ? 'interface' : 'component'} "${q(c.name) || ' '}"${st} as ${id.get(c.id)}`
    const kids = d.components.filter((k) => parent.get(k.id) === c.id)
    if (!kids.length) return out.push(head)
    out.push(`${head} {`)
    kids.forEach((k) => put(k, depth + 1))
    out.push(`${pad}}`)
  }
  d.components.filter((c) => !parent.get(c.id)).forEach((c) => put(c, 0))
  for (const l of d.links) {
    const a = id.get(l.from)
    const b = id.get(l.to)
    const text = l.label.trim() ? ` : ${q(l.label)}` : ''
    if (a && b) out.push(l.type === 'provides' ? `${a} -- ${b}${text}` : `${a} ..> ${b}${l.type === 'requires' && !text ? ' : requires' : text}`)
  }
  out.push('@enduml')
  return out.join('\n')
}

// Every component and interface with the container it is in and what it is linked to.
export function toComponentMarkdown(_p: Project, d: ComponentDiagram): string {
  const name = (id: string) => q(d.components.find((x) => x.id === id)?.name ?? '')
  const out = [tr('# コンポーネント: {name}', { name: d.name }), '', tr('| 名前 | 種類 | 所属 | 接続 |'), '| --- | --- | --- | --- |']
  for (const c of d.components) {
    const links = d.links.filter((l) => l.from === c.id || l.to === c.id).map((l) => `${LINK_NAME(l.type)}: ${l.from === c.id ? `→ ${name(l.to)}` : `← ${name(l.from)}`}${l.label.trim() ? ` (${q(l.label)})` : ''}`)
    out.push(`| ${q(c.name)} | ${KIND_NAME(c.kind)} | ${q(parentOf(d, c)?.name ?? '')} | ${links.join('<br>')} |`)
  }
  return out.join('\n')
}
