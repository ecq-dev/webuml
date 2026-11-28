import { oneLine } from '../../board/text'
import type { BoxDiagram, BoxLink, BoxNode } from '../../types'
import { parentOf, type BoxConfig } from '../box/kit'

// SysML v2 textual notation of a diagram. A diagram is a view of a model, so each one is written as a package of its own.

export const KEYWORDS = new Set(['about', 'accept', 'action', 'actor', 'after', 'alias', 'all', 'allocate', 'allocation', 'analysis', 'and', 'as', 'assert', 'assign', 'assume', 'at', 'attribute', 'bind', 'binding', 'by', 'calc', 'case', 'comment', 'concern', 'connect', 'connection', 'constant', 'constraint', 'crosses', 'decide', 'def', 'default', 'defined', 'dependency', 'derived', 'do', 'doc', 'else', 'end', 'entry', 'enum', 'event', 'exhibit', 'exit', 'expose', 'false', 'filter', 'first', 'flow', 'for', 'fork', 'frame', 'from', 'hastype', 'if', 'implies', 'import', 'in', 'include', 'individual', 'inout', 'interface', 'istype', 'item', 'join', 'language', 'library', 'locale', 'loop', 'merge', 'message', 'meta', 'metadata', 'nonunique', 'not', 'null', 'objective', 'occurrence', 'of', 'or', 'ordered', 'out', 'package', 'parallel', 'part', 'perform', 'port', 'private', 'protected', 'public', 'redefines', 'ref', 'references', 'render', 'rendering', 'rep', 'require', 'requirement', 'return', 'satisfy', 'send', 'snapshot', 'specializes', 'stakeholder', 'standard', 'state', 'subject', 'subsets', 'succession', 'terminate', 'then', 'timeslice', 'to', 'transition', 'true', 'until', 'use', 'variant', 'variation', 'verification', 'verify', 'via', 'view', 'viewpoint', 'when', 'while', 'xor'])

// A name as the notation takes it: anything but a plain identifier goes in single quotes.
export const sysmlName = (raw: string) => {
  const s = oneLine(raw)
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(s) && !KEYWORDS.has(s) ? s : `'${s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`
}

// "engine : Engine" is a usage called engine, of the definition Engine.
export function splitTyped(raw: string): { name: string; type: string } {
  const m = /^(.*?)\s*[::]\s*(.+)$/.exec(oneLine(raw))
  return m ? { name: m[1], type: m[2] } : { name: oneLine(raw), type: '' }
}

// "event [guard] / action", each part optional.
export function splitTransition(raw: string): { event: string; guard: string; action: string } {
  const m = /^([^[/]*)(?:\[([^\]]*)\])?\s*(?:\/\s*(.*))?$/.exec(oneLine(raw))
  return { event: m?.[1].trim() ?? oneLine(raw), guard: m?.[2]?.trim() ?? '', action: m?.[3]?.trim() ?? '' }
}

// A condition written as an expression stays as it is; text in another language is a name.
const expression = (s: string) => (/^[\x20-\x7e]+$/.test(s) ? s : sysmlName(s))
const lines = (n: BoxNode) => n.body.split('\n').map((l) => l.trim()).filter(Boolean)
const doc = (text: string) => `doc /* ${text.replace(/\*\//g, '* /')} */`
const multiplicity = (s: string) => (s.trim() ? ` [${s.trim()}]` : '')

// The model as a tree: each box with its name, unique within the diagram, and its place by where it lies.
function treeOf(c: BoxConfig, d: BoxDiagram) {
  const names = new Map<string, string>()
  const used = new Set<string>()
  for (const n of d.nodes) {
    const base = splitTyped(n.name).name || `${n.kind}${names.size + 1}`
    let name = base
    for (let i = 2; used.has(name); i++) name = `${base}_${i}`
    used.add(name)
    names.set(n.id, name)
  }
  const parent = new Map(d.nodes.map((n) => [n.id, parentOf(c, d, n)?.id]))
  const kids = (id: string | undefined) => d.nodes.filter((n) => parent.get(n.id) === id)
  const name = (id: string) => sysmlName(names.get(id) ?? '')
  // The way to a box from the top of the package, with `sep` between the names.
  const path = (id: string, sep: string, up = parent): string => {
    const seen = new Set<string>()
    const out: string[] = []
    for (let at: string | undefined = id; at && !seen.has(at); at = up.get(at)) {
      seen.add(at)
      out.unshift(name(at))
    }
    return out.join(sep)
  }
  return { names, parent, kids, name, path }
}

// The name each box is written under (unique in the diagram): what a text refers to it by.
export const nameKeys = (c: BoxConfig, d: BoxDiagram) => treeOf(c, d).names

const wrap = (d: BoxDiagram, body: string[]) => [`package ${sysmlName(d.name)} {`, ...body.map((l) => (l ? `  ${l}` : l)), '}'].join('\n')
// A declaration with the lines of its body, or just a semicolon when it has none.
const block = (head: string, body: string[]) => (body.length ? [`${head} {`, ...body.map((l) => `  ${l}`), '}'] : [`${head};`])

// Requirements: contained ones are nested; `satisfy` is written as such, the others as dependencies with a note of what they are.
export function toRequirementText(c: BoxConfig, d: BoxDiagram): string {
  const t = treeOf(c, d)
  const up = new Map(d.links.filter((l) => l.type === 'contain').map((l) => [l.to, l.from]))
  const kids = (id: string) => d.links.filter((l) => l.type === 'contain' && l.from === id).flatMap((l) => d.nodes.filter((n) => n.id === l.to))
  const seen = new Set<string>()
  const write = (n: BoxNode): string[] => {
    if (seen.has(n.id)) return []
    seen.add(n.id)
    const id = n.stereotype.trim() ? `<${sysmlName(n.stereotype)}> ` : ''
    const { type } = splitTyped(n.name)
    const typed = type ? ` : ${sysmlName(type)}` : ''
    const text = lines(n).join(' ')
    if (n.kind === 'part') return [`part ${t.name(n.id)}${typed};`]
    if (n.kind === 'verification') {
      const targets = d.links.filter((l) => l.type === 'verify' && l.from === n.id).map((l) => `  verify ${t.path(l.to, '::', up)};`)
      return block(`verification ${t.name(n.id)}${typed}`, [...(text ? [doc(text)] : []), ...(targets.length ? ['objective {', ...targets, '}'] : [])])
    }
    return block(`${n.kind === 'requirementdef' ? 'requirement def' : 'requirement'} ${id}${t.name(n.id)}${typed}`, [...(text ? [doc(text)] : []), ...kids(n.id).flatMap(write)])
  }
  const body = d.nodes.filter((n) => !up.has(n.id)).flatMap(write)
  // Whatever a circle of "contains" left out.
  body.push(...d.nodes.flatMap(write))
  const rest = d.links.flatMap((l: BoxLink) => {
    const a = t.path(l.from, '::', up)
    const b = t.path(l.to, '::', up)
    if (l.type === 'satisfy') return [`satisfy ${b} by ${a};`]
    if (l.type === 'derive' || l.type === 'refine' || l.type === 'trace') return [`// ${l.type}${l.label.trim() ? `: ${oneLine(l.label)}` : ''}`, `dependency from ${a} to ${b};`]
    return []
  })
  return wrap(d, rest.length && body.length ? [...body, '', ...rest] : [...body, ...rest])
}

const STRUCTURE_WORD: Record<string, string> = { partdef: 'part def', part: 'part', attributedef: 'attribute def', portdef: 'port def', itemdef: 'item def', package: 'package' }
const featureLine = (l: string) => (/^(attribute|part|port|item|ref|in|out|inout|doc|action|perform|exhibit)\b/.test(l) ? (l.endsWith(';') || l.endsWith('}') ? l : `${l};`) : `attribute ${l.replace(/;$/, '').replace(/^[+\-#~]\s*/, '').replace(/^(\S+)\s*:\s*/, (_, a: string) => `${sysmlName(a)} : `)};`)

// Definitions and usages: a generalization goes in the head, a composition inside the whole, a type after the name.
export function toStructureText(c: BoxConfig, d: BoxDiagram): string {
  const t = treeOf(c, d)
  const kindOf = (id: string) => d.nodes.find((n) => n.id === id)?.kind
  const rawName = (id: string) => t.names.get(id) ?? ''
  // A usage that is a part of something is written only there.
  const owned = new Map(d.links.filter((l) => l.type === 'composition' && kindOf(l.to) === 'part').map((l) => [l.to, l.from]))
  const seen = new Set<string>()
  const write = (n: BoxNode): string[] => {
    if (seen.has(n.id)) return []
    seen.add(n.id)
    if (n.kind === 'package') return block(`package ${t.name(n.id)}`, t.kids(n.id).filter((m) => !owned.has(m.id)).flatMap(write))
    const supers = d.links.filter((l) => l.type === 'specializes' && l.from === n.id).map((l) => t.name(l.to))
    const typedBy = d.links.filter((l) => l.type === 'typing' && l.from === n.id).map((l) => t.name(l.to))
    const typeName = splitTyped(n.name).type
    const types = [...(typeName ? [sysmlName(typeName)] : []), ...typedBy]
    const parts = d.links.filter((l) => l.type === 'composition' && l.from === n.id).flatMap((l) => {
      const to = d.nodes.find((m) => m.id === l.to)
      if (!to) return []
      if (to.kind === 'part') return write(to)
      // A definition stays where it is; the whole gets a usage of it, named by the line or after the definition.
      const feature = oneLine(l.label) || rawName(l.to).replace(/^./, (x) => x.toLowerCase())
      return [`${to.kind === 'attributedef' ? 'attribute' : to.kind === 'portdef' ? 'port' : to.kind === 'itemdef' ? 'item' : 'part'} ${sysmlName(feature)} : ${t.name(l.to)}${multiplicity(l.toEnd)};`]
    })
    const head = `${STRUCTURE_WORD[n.kind] ?? 'part'} ${t.name(n.id)}${types.length ? ` : ${types.join(', ')}` : ''}${supers.length ? ` :> ${supers.join(', ')}` : ''}`
    return block(head, [...lines(n).map(featureLine), ...parts, ...t.kids(n.id).filter((m) => !owned.has(m.id)).flatMap(write)])
  }
  return wrap(d, [...t.kids(undefined).filter((n) => !owned.has(n.id)).flatMap(write), ...d.nodes.flatMap(write)])
}

// Parts with their ports, nested as they lie, then what connects them, by the way down from the top.
export function toInterconnectText(c: BoxConfig, d: BoxDiagram): string {
  const t = treeOf(c, d)
  const write = (n: BoxNode): string[] => {
    const { type } = splitTyped(n.name)
    return block(`${n.kind === 'port' ? 'port' : 'part'} ${t.name(n.id)}${type ? ` : ${sysmlName(type)}` : ''}`, [...lines(n).map(featureLine), ...t.kids(n.id).flatMap(write)])
  }
  const body = t.kids(undefined).flatMap(write)
  const links = d.links.map((l) => {
    const a = t.path(l.from, '.')
    const b = t.path(l.to, '.')
    const named = oneLine(l.label) ? `${sysmlName(l.label)} ` : ''
    if (l.type === 'flow') return `flow ${named}from ${a} to ${b};`
    if (l.type === 'interface') return `interface ${named}connect ${a} to ${b};`
    return `connection ${named}connect ${a} to ${b};`
  })
  return wrap(d, links.length && body.length ? [...body, '', ...links] : [...body, ...links])
}

// An action with its steps declared, then the order between them. The start and the end marks are the library's `start` and `done`.
export function toActionText(c: BoxConfig, d: BoxDiagram): string {
  const t = treeOf(c, d)
  const kind = new Map(d.nodes.map((n) => [n.id, n.kind]))
  const ref = (id: string) => (kind.get(id) === 'start' ? 'start' : kind.get(id) === 'done' ? 'done' : t.name(id))
  const steps = d.nodes.flatMap((n) => {
    if (n.kind === 'start' || n.kind === 'done') return []
    const word = n.kind === 'action' ? 'action' : n.kind
    const { type } = splitTyped(n.name)
    return block(`${word} ${t.name(n.id)}${type ? ` : ${sysmlName(type)}` : ''}`, lines(n).length ? [doc(lines(n).join(' '))] : [])
  })
  const order = d.links.map((l) => `first ${ref(l.from)}${l.label.trim() ? ` if ${expression(l.label)}` : ''} then ${ref(l.to)};`)
  return wrap(d, block(`action ${sysmlName(`${d.name}_action`)}`, order.length && steps.length ? [...steps, '', ...order] : [...steps, ...order]))
}

// A state with its substates. A transition is written in the state that holds its source; `entry; then x;` for the start mark, `done` for the end mark.
export function toStateText(c: BoxConfig, d: BoxDiagram): string {
  const t = treeOf(c, d)
  const kind = new Map(d.nodes.map((n) => [n.id, n.kind]))
  const inside = (owner: string | undefined): string[] => {
    const kids = t.kids(owner)
    const out: string[] = []
    for (const n of kids) if (n.kind === 'entry') for (const l of d.links.filter((x) => x.from === n.id)) out.push('entry;', `then ${kind.get(l.to) === 'final' ? 'done' : t.name(l.to)};`)
    for (const n of kids) {
      if (n.kind !== 'state') continue
      const behaviour = lines(n).flatMap((line) => {
        const m = /^(entry|do|exit)\s*\/\s*(.+)$/.exec(line)
        return m ? [`${m[1]} action ${sysmlName(m[2])};`] : [doc(line)]
      })
      out.push(...block(`state ${t.name(n.id)}`, [...behaviour, ...inside(n.id)]))
    }
    for (const n of kids) {
      if (n.kind !== 'state') continue
      for (const l of d.links.filter((x) => x.from === n.id)) {
        const { event, guard, action } = splitTransition(l.label)
        const to = kind.get(l.to) === 'final' ? 'done' : t.name(l.to)
        out.push(`transition first ${t.name(n.id)}${event ? ` accept ${sysmlName(event)}` : ''}${guard ? ` if ${expression(guard)}` : ''}${action ? ` do ${sysmlName(action)}` : ''} then ${to};`)
      }
    }
    return out
  }
  return wrap(d, block(`state ${sysmlName(`${d.name}_states`)}`, inside(undefined)))
}
