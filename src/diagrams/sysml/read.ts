import { tr } from '../../i18n'
import type { BoxDiagram } from '../../types'
import { Head, parseStatements, type Problem, type Stmt } from './parse'

// What a SysML v2 text says, for each view: the boxes (by the name they are written under) and the lines between them.
// It reads what ./text.ts writes. Each box has a `key`, its name in the text, which is how a box already in the diagram is found again.

export interface PNode {
  key: string
  kind: string
  // As the box shows it, e.g. "engine : Engine".
  name: string
  stereotype: string
  body: string
  // The box it is written inside.
  parent?: string
  // Names after `:` / `:>` still to be taken for a type, a line or a plain part of the name (structure view).
  types?: string[]
  supers?: string[]
  // `part x : X;` inside a definition: a part of it (a line with the part's name) rather than a box.
  usage?: { multiplicity: string }
  at: number
}

export interface PLink {
  type: string
  from: string
  to: string
  label: string
  toEnd: string
}

export interface Parsed {
  nodes: PNode[]
  links: PLink[]
  problems: Problem[]
}

const skipMessage = () => tr('未対応の記法です(図には反映されません)')
const displayName = (name: string, type: string) => (type ? `${name} : ${type}` : name)
const docText = (stmts: Stmt[] | undefined) => (stmts ?? []).filter((s) => s.head[0]?.v === 'doc' && s.head[1]?.t === 'block').map((s) => s.head[1].v).join('\n')

class Reader {
  nodes: PNode[] = []
  links: PLink[] = []
  problems: Problem[] = []
  readonly src: string
  constructor(src: string) {
    this.src = src
  }
  head(s: Stmt) {
    return new Head(s.head, this.src)
  }
  skip(s: Stmt) {
    this.problems.push({ severity: 'warning', message: skipMessage(), from: s.s, to: s.e })
  }
  node(n: Omit<PNode, 'at'> & { at: number }) {
    this.nodes.push(n)
    return n
  }
  has(key: string) {
    return this.nodes.some((n) => n.key === key)
  }
  // `name : Type` after a keyword: [name, type].
  nameAndType(h: Head): [string, string] {
    const name = h.name() ?? ''
    const type = h.takeSym(':') ? (h.name() ?? '') : ''
    return [name, type]
  }
}

// The statements inside the package a diagram is written as (or the text's own, when it has no package).
function inner(stmts: Stmt[], word = 'package'): Stmt[] {
  const top = stmts.find((s) => s.head[0]?.t === 'id' && s.head[0].v === word && s.body)
  return top?.body ?? stmts
}

export function readRequirement(src: string): Parsed {
  const r = new Reader(src)
  const { stmts, problems } = parseStatements(src)
  r.problems.push(...problems)
  const decl = (s: Stmt, parent?: string) => {
    const h = r.head(s)
    if (h.takeId('requirement')) {
      const def = h.takeId('def')
      let id = ''
      if (h.takeSym('<')) {
        id = h.name() ?? ''
        h.takeSym('>')
      }
      const [name, type] = r.nameAndType(h)
      if (!name) return r.skip(s)
      r.node({ key: name, kind: def ? 'requirementdef' : 'requirement', name: displayName(name, type), stereotype: id, body: docText(s.body), at: s.s })
      if (parent) r.links.push({ type: 'contain', from: parent, to: name, label: '', toEnd: '' })
      for (const k of s.body ?? []) if (k.head[0]?.v === 'requirement') decl(k, name)
      return
    }
    if (h.takeId('part')) {
      const [name, type] = r.nameAndType(h)
      if (!name) return r.skip(s)
      return void r.node({ key: name, kind: 'part', name: displayName(name, type), stereotype: '', body: '', at: s.s })
    }
    if (h.takeId('verification')) {
      const [name, type] = r.nameAndType(h)
      if (!name) return r.skip(s)
      r.node({ key: name, kind: 'verification', name: displayName(name, type), stereotype: '', body: docText(s.body), at: s.s })
      for (const o of s.body ?? []) {
        if (o.head[0]?.v !== 'objective') continue
        for (const v of o.body ?? []) {
          const vh = r.head(v)
          if (vh.takeId('verify')) {
            const to = vh.path().at(-1)
            if (to) r.links.push({ type: 'verify', from: name, to, label: '', toEnd: '' })
          }
        }
      }
      return
    }
    if (h.takeId('satisfy')) {
      const to = h.path().at(-1)
      const by = h.takeId('by') ? h.path().at(-1) : undefined
      if (!to || !by) return r.skip(s)
      return void r.links.push({ type: 'satisfy', from: by, to, label: '', toEnd: '' })
    }
    if (h.takeId('dependency')) {
      const from = h.takeId('from') ? h.path().at(-1) : undefined
      const to = h.takeId('to') ? h.path().at(-1) : undefined
      if (!from || !to) return r.skip(s)
      const m = /^(derive|refine|trace)(?::\s*(.*))?$/.exec(s.note)
      return void r.links.push({ type: m?.[1] ?? 'trace', from, to, label: m?.[2] ?? '', toEnd: '' })
    }
    r.skip(s)
  }
  for (const s of inner(stmts)) decl(s)
  return { nodes: r.nodes, links: r.links, problems: r.problems }
}

const DEFS = ['part', 'attribute', 'port', 'item']
const FEATURE = ['port', 'item', 'ref', 'in', 'out', 'inout', 'action', 'perform', 'exhibit']
const STRUCT_KIND: Record<string, string> = { part: 'partdef', attribute: 'attributedef', port: 'portdef', item: 'itemdef' }

// The lines a body gives to its box: attributes and other features as the box lists them.
function featureLines(r: Reader, body: Stmt[] | undefined, not: string[] = []): string[] {
  const out: string[] = []
  for (const s of body ?? []) {
    const w = s.head[0]
    if (!w) continue
    if (w.v === 'doc' && s.head[1]?.t === 'block') out.push(`doc /* ${s.head[1].v} */`)
    else if (w.t === 'id' && w.v === 'attribute') {
      const h = r.head(s)
      h.i = 1
      const name = h.name() ?? ''
      const rest = h.rawUntil(() => false)
      out.push(rest ? `${name} ${rest}`.trim() : name)
    } else if (w.t === 'id' && FEATURE.includes(w.v) && !not.includes(w.v)) out.push(r.src.slice(w.s, s.head[s.head.length - 1].e))
  }
  return out
}

// `extra`: names of definitions the diagram already has (a part of one is written `part x : Def;`); `parts`: names of the part boxes it has (those stay boxes).
export function readStructure(src: string, extra: Iterable<string> = [], parts: Iterable<string> = []): Parsed {
  const r = new Reader(src)
  const { stmts, problems } = parseStatements(src)
  r.problems.push(...problems)
  const known = new Set(extra)
  const existingParts = new Set(parts)
  const collect = (list: Stmt[]) => {
    for (const s of list) {
      if (s.head[0]?.v === 'part' && s.head[1]?.v === 'def' && s.head[2]) known.add(s.head[2].v)
      if (s.body) collect(s.body)
    }
  }
  collect(stmts)
  const decl = (s: Stmt, parent?: string, owner?: string) => {
    const h = r.head(s)
    if (h.takeId('package')) {
      const name = h.name()
      if (!name) return r.skip(s)
      r.node({ key: name, kind: 'package', name, stereotype: '', body: '', parent, at: s.s })
      for (const k of s.body ?? []) decl(k, name)
      return
    }
    const word = h.peek()?.v
    if (!DEFS.includes(word ?? '')) return r.skip(s)
    h.i++
    const def = h.takeId('def')
    const name = h.name()
    if (!name) return r.skip(s)
    const types: string[] = []
    const supers: string[] = []
    const list = (into: string[]) => {
      for (let n = h.name(); n !== undefined; n = h.takeSym(',') ? h.name() : undefined) into.push(n)
    }
    if (h.takeSym(':')) list(types)
    if (h.takeSym(':>')) list(supers)
    const multiplicity = h.multiplicity()
    // A part of the definition it is written in.
    if (!def && word === 'part' && owner && !s.body && types.length === 1 && known.has(types[0]) && !known.has(name) && !existingParts.has(name)) {
      return void r.links.push({ type: 'composition', from: owner, to: types[0], label: name === types[0].replace(/^./, (x) => x.toLowerCase()) ? '' : name, toEnd: multiplicity })
    }
    const kind = def ? STRUCT_KIND[word!] : 'part'
    if (!def && word !== 'part') return r.skip(s)
    const node = r.node({ key: name, kind, name, stereotype: '', body: featureLines(r, s.body).join('\n'), parent, types, supers, at: s.s })
    if (owner && !def) r.links.push({ type: 'composition', from: owner, to: name, label: '', toEnd: multiplicity })
    for (const k of s.body ?? []) {
      const kw = k.head[0]?.v
      if (kw === 'package' || (DEFS.includes(kw ?? '') && (k.head[1]?.v === 'def' || kw === 'part'))) decl(k, node.key, node.key)
    }
  }
  for (const s of inner(stmts)) decl(s)
  return resolveTypes({ nodes: r.nodes, links: r.links, problems: r.problems })
}

// A type or a general definition that is a box of the diagram becomes a line; any other type stays in the name.
function resolveTypes(p: Parsed): Parsed {
  const keys = new Set(p.nodes.map((n) => n.key))
  for (const n of p.nodes) {
    let name = n.name
    for (const t of n.types ?? []) {
      if (keys.has(t)) p.links.push({ type: 'typing', from: n.key, to: t, label: '', toEnd: '' })
      else if (name === n.key) name = displayName(n.key, t)
    }
    for (const t of n.supers ?? []) {
      if (keys.has(t)) p.links.push({ type: 'specializes', from: n.key, to: t, label: '', toEnd: '' })
      else p.problems.push({ severity: 'warning', message: tr('{name} は、この図にありません', { name: t }), from: n.at, to: n.at + n.key.length })
    }
    n.name = name
  }
  return p
}

export function readInterconnect(src: string): Parsed {
  const r = new Reader(src)
  const { stmts, problems } = parseStatements(src)
  r.problems.push(...problems)
  const decl = (s: Stmt, parent?: string) => {
    const h = r.head(s)
    const word = h.peek()?.v
    if (word === 'part' || word === 'port') {
      h.i++
      const [name, type] = r.nameAndType(h)
      if (!name) return r.skip(s)
      r.node({ key: name, kind: word, name: displayName(name, type), stereotype: '', body: featureLines(r, s.body, ['port']).join('\n'), parent, at: s.s })
      for (const k of s.body ?? []) if (k.head[0]?.v === 'part' || k.head[0]?.v === 'port') decl(k, name)
      return
    }
    if (word === 'flow' || word === 'interface' || word === 'connection') {
      h.i++
      const named = (stop: string) => (h.isId(stop) ? '' : (h.name() ?? ''))
      const label = named(word === 'flow' ? 'from' : 'connect')
      if (!h.takeId(word === 'flow' ? 'from' : 'connect')) return r.skip(s)
      const a = h.path().at(-1)
      const b = h.takeId('to') ? h.path().at(-1) : undefined
      if (!a || !b) return r.skip(s)
      return void r.links.push({ type: word === 'flow' ? 'flow' : word === 'interface' ? 'interface' : 'connect', from: a, to: b, label, toEnd: '' })
    }
    r.skip(s)
  }
  for (const s of inner(stmts)) decl(s)
  return { nodes: r.nodes, links: r.links, problems: r.problems }
}

export function readAction(src: string): Parsed {
  const r = new Reader(src)
  const { stmts, problems } = parseStatements(src)
  r.problems.push(...problems)
  const mark = (name: string) => {
    if ((name === 'start' || name === 'done') && !r.has(name)) r.node({ key: name, kind: name, name: '', stereotype: '', body: '', at: 0 })
    return name
  }
  const pkg = inner(stmts)
  const wrapper = pkg.find((s) => s.head[0]?.v === 'action')
  for (const s of wrapper ? (wrapper.body ?? []) : pkg) {
    const h = r.head(s)
    const word = h.peek()?.v ?? ''
    if (['action', 'decide', 'merge', 'fork', 'join'].includes(word)) {
      h.i++
      const [name, type] = r.nameAndType(h)
      if (!name) {
        r.skip(s)
        continue
      }
      r.node({ key: name, kind: word, name: displayName(name, type), stereotype: '', body: docText(s.body), at: s.s })
    } else if (word === 'first') {
      h.i++
      const a = h.name()
      const label = h.takeId('if') ? h.rawUntil((t) => t.t === 'id' && t.v === 'then') : ''
      const b = h.takeId('then') ? h.name() : undefined
      if (!a || !b) {
        r.skip(s)
        continue
      }
      r.links.push({ type: 'succession', from: mark(a), to: mark(b), label, toEnd: '' })
    } else r.skip(s)
  }
  return { nodes: r.nodes, links: r.links, problems: r.problems }
}

export const entryKey = (owner?: string) => `entry@${owner ?? ''}`

export function readState(src: string): Parsed {
  const r = new Reader(src)
  const { stmts, problems } = parseStatements(src)
  r.problems.push(...problems)
  const target = (name: string) => {
    if (name === 'done' && !r.has('done')) r.node({ key: 'done', kind: 'final', name: '', stereotype: '', body: '', at: 0 })
    return name
  }
  const inside = (body: Stmt[], owner?: string) => {
    let entry = false
    for (const s of body) {
      const h = r.head(s)
      const word = h.peek()?.v ?? ''
      if (word === 'entry' && s.head.length === 1) {
        entry = true
        if (!r.has(entryKey(owner))) r.node({ key: entryKey(owner), kind: 'entry', name: '', stereotype: '', body: '', parent: owner, at: s.s })
      } else if (word === 'then' && entry) {
        h.i++
        const to = h.name()
        if (to) r.links.push({ type: 'transition', from: entryKey(owner), to: target(to), label: '', toEnd: '' })
        entry = false
      } else if (word === 'state') {
        h.i++
        const name = h.name()
        if (!name) {
          r.skip(s)
          continue
        }
        const lines = (s.body ?? []).flatMap((k) => {
          const kh = r.head(k)
          const w = kh.peek()?.v
          if ((w === 'entry' || w === 'do' || w === 'exit') && k.head[1]?.v === 'action') {
            kh.i = 2
            return [`${w} / ${kh.name() ?? ''}`]
          }
          return k.head[0]?.v === 'doc' && k.head[1]?.t === 'block' ? [k.head[1].v] : []
        })
        r.node({ key: name, kind: 'state', name, stereotype: '', body: lines.join('\n'), parent: owner, at: s.s })
        inside(s.body ?? [], name)
      } else if (word === 'transition') {
        h.i++
        const from = h.takeId('first') ? h.name() : undefined
        const event = h.takeId('accept') ? (h.name() ?? '') : ''
        const stop = (t: { t: string; v: string }) => t.t === 'id' && (t.v === 'do' || t.v === 'then')
        const guard = h.takeId('if') ? h.rawUntil(stop) : ''
        const action = h.takeId('do') ? (h.name() ?? '') : ''
        const to = h.takeId('then') ? h.name() : undefined
        if (!from || !to) {
          r.skip(s)
          continue
        }
        const label = `${event}${guard ? ` [${guard}]` : ''}${action ? ` / ${action}` : ''}`.trim()
        r.links.push({ type: 'transition', from, to: target(to), label, toEnd: '' })
      } else if (!['entry', 'do', 'exit', 'doc', 'then'].includes(word)) r.skip(s)
    }
  }
  const pkg = inner(stmts)
  const wrapper = pkg.find((s) => s.head[0]?.v === 'state')
  inside(wrapper ? (wrapper.body ?? []) : pkg)
  return { nodes: r.nodes, links: r.links, problems: r.problems }
}

export type Reading = (src: string, d: BoxDiagram) => Parsed
