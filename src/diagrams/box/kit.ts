import { containerOf } from '../../board/containment'
import { lookOf } from '../../board/linePath'
import { normalizeNotes } from '../../board/noteData'
import { oneLine } from '../../board/text'
import { tr } from '../../i18n'
import type { BoxDiagram, BoxDiagramType, BoxLink, BoxNode, DiagramGroup, DiagramLink, DiagramType, Project } from '../../types'
import { uid } from '../../util'
import { linkName } from '../links'
import type { DiagramModel, ExportFormat } from '../types'

// A kind of diagram made of boxes and lines, described as data: its parts, how they look and how they are written as code.
// Package, object, composite structure, profile, communication and interaction overview diagrams are such descriptions.

export type BoxShape = 'box' | 'package' | 'round' | 'ellipse' | 'circle' | 'final' | 'diamond' | 'bar' | 'frame' | 'port' | 'actor' | 'outline' | 'icon' | 'screen' | 'zone' | 'lane' | 'widget'

export interface BoxKindDef {
  key: string
  label: string
  icon: string
  shape: BoxShape
  // Written above the name and fixed for the kind («metaclass»); `editStereotype` lets the user write one.
  stereotype?: string
  editStereotype?: boolean
  // That field holds something else, under this name (a requirement's ID).
  stereotypeLabel?: string
  // A mark with no name of its own (start, end, a bar).
  nameless?: boolean
  // Made with no name (it may be given one: a commit's message).
  blank?: boolean
  // Made at its size, so that it holds the boxes that lie on it (a branch line).
  sized?: boolean
  // On dropping, its centre goes onto the middle of the `lane` it lies in.
  onLane?: boolean
  placeholder?: string
  // The lines inside the box, and the label of their field.
  body?: { label: string; placeholder?: string }
  // Its size when it is not the usual one of the diagram (a port is small: it counts as inside by its own centre).
  size?: { width: number; height: number }
  // Can be made larger to hold other boxes.
  holds?: boolean
  // Points to another diagram (or an element in it).
  // `keepName`: the box keeps its own name (it does not take the name of what it points to); `opens`: a double click goes to the diagram.
  linkTo?: { types: DiagramType[]; element?: boolean; label: string; elementLabel?: string; keepName?: boolean; opens?: boolean }
  // Shape `outline`: its outline as a path in a 100 x 100 box, stretched to the text (with `edge`, where lines end on it).
  outline?: string
  edge?: 'rhombus'
  // How Mermaid's flowchart writes the shape, when not as by `shape`: what goes before and after the text.
  mermaid?: [string, string]
  // The word of a frame's tag.
  tag?: string
  // Name, as shown: the underlined "name : Class" of an object.
  title?: 'instance'
  puml: string
}

export interface BoxLinkDef {
  key: string
  label: string
  dashed?: boolean
  head?: 'none' | 'open' | 'filled' | 'hollow'
  // A diamond at the start of the line (the whole): filled for a composition, hollow for what is shared.
  whole?: boolean | 'shared'
  // The word written on the line («import»).
  word?: string
  hint?: string
}

export interface BoxConfig {
  type: BoxDiagramType
  group: DiagramGroup
  label: string
  description: string
  icon: string
  size: { width: number; height: number }
  kinds: BoxKindDef[]
  links: BoxLinkDef[]
  hint: string
  // Words for the summary line, e.g. "パッケージ" for 3 boxes.
  nodeWord: string
  linkWord: string
  // Multiplicities at the ends of a line.
  ends?: boolean
  // A line's label has several lines (the messages of a communication diagram).
  lines?: { label: string; placeholder?: string }
  // Whether a line may go from a box to itself.
  selfLoops?: boolean
  // The kind a box adds next to itself; none: its own.
  next?: (n: BoxNode) => string
  // The kinds offered as icons beside a chosen box, each adding that kind joined from it (when set, in place of the one `next`).
  follows?: (n: BoxNode) => (string | { kind: string; how?: string; arrow?: 'none' })[]
  // The new box goes below the chosen one (a flow runs downwards) instead of to its right.
  growDown?: (from: BoxNode, kind: string) => boolean
  // The lines a linked frame shows.
  preview?: (p: Pick<Project, 'diagrams'>, n: BoxNode) => string[]
}

export const kindDef = (c: BoxConfig, key: string) => c.kinds.find((k) => k.key === key) ?? c.kinds[0]
export const linkDef = (c: BoxConfig, key: string) => c.links.find((l) => l.key === key) ?? c.links[0]

export const newBoxNode = (c: BoxConfig, n: number, kind: string, x: number, y: number): BoxNode => {
  const k = kindDef(c, kind)
  return {
    id: uid(),
    detail: '',
    kind: k.key,
    name: k.nameless || k.blank ? '' : `${k.label}${n}`,
    stereotype: '',
    body: '',
    w: k.sized && k.size ? k.size.width : 0,
    h: k.sized && k.size ? k.size.height : 0,
    x,
    y,
  }
}
export const newBoxLink = (c: BoxConfig, from: string, to: string, type?: string): BoxLink => ({ id: uid(), detail: '', from, to, type: linkDef(c, type ?? '').key, label: '', fromEnd: '', toEnd: '' })

export const sizeOf = (c: BoxConfig, n: BoxNode) => kindDef(c, n.kind).size ?? c.size
export const parentOf = (c: BoxConfig, d: Pick<BoxDiagram, 'nodes'>, n: BoxNode) => containerOf(d.nodes, n, sizeOf(c, n), (x) => !!kindDef(c, x.kind).holds)

// What a box says: its own name, with the class or diagram it points to.
export function boxTitle(c: BoxConfig, p: Pick<Project, 'diagrams'>, n: BoxNode) {
  const k = kindDef(c, n.kind)
  const target = n.link && !k.linkTo?.keepName ? linkName(p, n.link) : undefined
  if (k.title === 'instance') return `${n.name}${target ? ` : ${target}` : ''}`
  return target ?? n.name
}

const q = (s: string) => oneLine(s).replace(/"/g, "'")
const bodyLines = (n: BoxNode) =>
  n.body
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
const stereo = (k: BoxKindDef, n: BoxNode) => [k.stereotype, n.stereotype.trim()].filter(Boolean) as string[]

// PlantUML: the boxes nested as they lie, then the lines.
export function toBoxPlantUML(c: BoxConfig, p: Project, d: BoxDiagram): string {
  const id = new Map(d.nodes.map((n, i) => [n.id, `n${i + 1}`]))
  const parent = new Map(d.nodes.map((n) => [n.id, parentOf(c, d, n)?.id]))
  const out = ['@startuml']
  const put = (n: BoxNode, depth: number) => {
    const pad = '  '.repeat(depth)
    const k = kindDef(c, n.kind)
    const st = stereo(k, n)
      .map((s) => ` <<${q(s)}>>`)
      .join('')
    const head = `${pad}${k.puml} "${q(boxTitle(c, p, n)) || ' '}" as ${id.get(n.id)}${st}`
    const kids = d.nodes.filter((m) => parent.get(m.id) === n.id)
    const lines = bodyLines(n)
    // Only the keywords of a class diagram take their lines between braces; the others take them as a note.
    const inBraces = k.puml === 'object' || k.puml === 'class'
    if (kids.length) {
      out.push(`${head} {`)
      kids.forEach((m) => put(m, depth + 1))
      out.push(`${pad}}`)
    } else if (lines.length && inBraces) out.push(`${head} {`, ...lines.map((l) => `${pad}  ${l}`), `${pad}}`)
    else out.push(head)
    if (lines.length && (kids.length || !inBraces)) out.push(`${pad}note bottom of ${id.get(n.id)}`, ...lines.map((l) => `${pad}  ${q(l)}`), `${pad}end note`)
  }
  d.nodes.filter((n) => !parent.get(n.id)).forEach((n) => put(n, 0))
  for (const l of d.links) {
    const a = id.get(l.from)
    const b = id.get(l.to)
    if (!a || !b) continue
    const def = linkDef(c, l.type)
    const line = def.dashed ? '..' : '--'
    const head = def.head === 'hollow' || def.head === 'filled' ? '|>' : def.head === 'open' ? '>' : ''
    const ends = (s: string) => (s.trim() ? ` "${q(s)}"` : '')
    const text = [def.word && `<<${def.word}>>`, ...l.label.split('\n').map(q)].filter(Boolean).join('\\n')
    out.push(`${a}${ends(l.fromEnd)} ${def.whole === 'shared' ? 'o' : def.whole ? '*' : ''}${line}${head}${ends(l.toEnd)} ${b}${text ? ` : ${text}` : ''}`)
  }
  out.push('@enduml')
  return out.join('\n')
}

const SHAPES: Record<BoxShape, (id: string, text: string) => string> = {
  box: (a, t) => `${a}["${t}"]`,
  package: (a, t) => `${a}["${t}"]`,
  frame: (a, t) => `${a}[["${t}"]]`,
  port: (a, t) => `${a}["${t}"]`,
  actor: (a, t) => `${a}(["${t}"])`,
  round: (a, t) => `${a}("${t}")`,
  ellipse: (a, t) => `${a}(["${t}"])`,
  circle: (a) => `${a}(( ))`,
  final: (a) => `${a}((( )))`,
  diamond: (a, t) => `${a}{"${t}"}`,
  bar: (a) => `${a}[" "]`,
  outline: (a, t) => `${a}["${t}"]`,
  icon: (a, t) => `${a}["${t}"]`,
  screen: (a, t) => `${a}["${t}"]`,
  zone: (a, t) => `${a}["${t}"]`,
  lane: (a, t) => `${a}["${t}"]`,
  widget: (a, t) => `${a}["${t}"]`,
}

// Mermaid flowchart: a container is a subgraph; the rest of the meaning is in the words.
export function toBoxMermaid(c: BoxConfig, p: Project, d: BoxDiagram): string {
  const id = new Map(d.nodes.map((n, i) => [n.id, `n${i + 1}`]))
  const parent = new Map(d.nodes.map((n) => [n.id, parentOf(c, d, n)?.id]))
  const out = ['flowchart LR']
  const text = (n: BoxNode) => {
    const k = kindDef(c, n.kind)
    const tag = k.tag ? [k.tag] : []
    return [...stereo(k, n).map((s) => `«${q(s)}»`), [...tag, q(boxTitle(c, p, n))].filter(Boolean).join(' '), ...bodyLines(n).map(q)].filter(Boolean).join('<br>') || ' '
  }
  const put = (n: BoxNode, pad: string) => {
    const kids = d.nodes.filter((m) => parent.get(m.id) === n.id)
    const k = kindDef(c, n.kind)
    if (!kids.length) return out.push(pad + (k.mermaid ? `${id.get(n.id)}${k.mermaid[0]}${text(n)}${k.mermaid[1]}` : SHAPES[k.shape](id.get(n.id)!, text(n))))
    out.push(`${pad}subgraph ${id.get(n.id)}["${text(n)}"]`)
    kids.forEach((m) => put(m, pad + '  '))
    out.push(`${pad}end`)
  }
  d.nodes.filter((n) => !parent.get(n.id)).forEach((n) => put(n, '  '))
  for (const l of d.links) {
    const a = id.get(l.from)
    const b = id.get(l.to)
    if (!a || !b) continue
    const def = linkDef(c, l.type)
    const arrow = def.dashed ? (def.head === 'none' ? '-.-' : '-.->') : def.head === 'none' ? '---' : '-->'
    const words = [l.fromEnd.trim(), def.word && `«${def.word}»`, ...l.label.split('\n').map(q), l.toEnd.trim()].filter(Boolean).join('<br>')
    out.push(`  ${a} ${arrow}${words ? `|"${words}"|` : ''} ${b}`)
  }
  return out.join('\n')
}

// Every box with what it holds and what it is joined to.
export function toBoxMarkdown(c: BoxConfig, p: Project, d: BoxDiagram): string {
  const name = (id: string) => {
    const n = d.nodes.find((x) => x.id === id)
    return n ? q(boxTitle(c, p, n)) || kindDef(c, n.kind).label : ''
  }
  const out = [`# ${c.label}: ${d.name}`, '', tr('| 名前 | 種類 | 所属 | 内容 | 接続 |'), '| --- | --- | --- | --- | --- |']
  for (const n of d.nodes) {
    const to = d.links.filter((l) => l.from === n.id).map((l) => `${linkDef(c, l.type).label} → ${name(l.to)}${l.label.trim() ? ` (${q(l.label)})` : ''}`)
    const owner = parentOf(c, d, n)
    out.push(`| ${name(n.id)} | ${kindDef(c, n.kind).label} | ${owner ? name(owner.id) : ''} | ${bodyLines(n).map(q).join('<br>')} | ${to.join('<br>')} |`)
  }
  return out.join('\n')
}

const nodeOf = (c: BoxConfig, n: Partial<BoxNode>): BoxNode => ({
  id: n.id ?? uid(),
  detail: n.detail ?? '',
  kind: kindDef(c, n.kind ?? '').key,
  name: n.name ?? '',
  stereotype: n.stereotype ?? '',
  body: n.body ?? '',
  ...(n.link && typeof n.link.diagram === 'string' ? { link: n.link } : {}),
  w: n.w ?? 0,
  h: n.h ?? 0,
  x: n.x ?? 0,
  y: n.y ?? 0,
})
const linkOf = (c: BoxConfig, l: Partial<BoxLink>): BoxLink => ({
  id: l.id ?? uid(),
  detail: l.detail ?? '',
  from: l.from ?? '',
  to: l.to ?? '',
  type: linkDef(c, l.type ?? '').key,
  label: l.label ?? '',
  fromEnd: l.fromEnd ?? '',
  toEnd: l.toEnd ?? '',
  ...lookOf(l),
})

// The data side of a kind described by a configuration.
export function boxModel(c: BoxConfig, extra: ExportFormat[] = []): DiagramModel<BoxDiagram> {
  return {
    type: c.type,
    group: c.group,
    label: c.label,
    description: c.description,
    icon: c.icon,
    create: (name) => ({ id: uid(), type: c.type, name, nodes: [], links: [], notes: [] }),
    normalize: (raw, base) => ({
      ...base,
      type: c.type,
      nodes: (raw.nodes ?? []).map((n: Partial<BoxNode>) => nodeOf(c, n)),
      links: (raw.links ?? []).map((l: Partial<BoxLink>) => linkOf(c, l)),
      notes: normalizeNotes(raw.notes),
    }),
    objectKind: (d, id) => {
      const n = d.nodes.find((x) => x.id === id)
      return n ? kindDef(c, n.kind).label : ''
    },
    summarize: (d) => `${c.label} / ${c.nodeWord}${d.nodes.length} ${c.linkWord}${d.links.length}`,
    exports: [
      ...extra,
      { id: 'puml', label: `PlantUML (${c.label})`, title: tr('PlantUMLに書き出し'), ext: '.puml', generate: (p: Project, d: BoxDiagram) => toBoxPlantUML(c, p, d) },
      { id: 'mmd', label: `Mermaid (${c.label})`, title: tr('Mermaidに書き出し'), ext: '.mmd', generate: (p: Project, d: BoxDiagram) => toBoxMermaid(c, p, d) },
      { id: 'md', label: `${c.label} (Markdown)`, title: tr('一覧に書き出し'), ext: '.md', generate: (p: Project, d: BoxDiagram) => toBoxMarkdown(c, p, d) },
    ],
    links: (d) => d.nodes.flatMap((n) => (n.link ? [n.link as DiagramLink] : [])),
    dropLinks: (d, alive) => ({ ...d, nodes: d.nodes.map((n) => (n.link && !alive(n.link) ? (({ link: _, ...rest }) => rest)(n) : n)) }),
    elements: (d) => d.nodes.map((n) => ({ id: n.id, name: n.name })),
  }
}
