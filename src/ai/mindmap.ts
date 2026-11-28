import { newBranch, newRelation, newTopic, withProgress } from '../diagrams/mindmap/model'
import { tidyMindmap } from '../diagrams/tidy'
import type { Branch, MindmapDiagram, Project, Topic } from '../types'
import type { UmlResult } from './uml'

// Writing a mind map from the AI: the tree of topics as it is (`root` with `children`), and the relation lines between topics by their text.
// Written whole: what the call describes becomes the map; a topic that is in the same place of the tree with the same text keeps its id, memo and dates.
type Input = Record<string, any>
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const list = <T = any>(v: unknown): T[] => (Array.isArray(v) ? v : [])
const bad = (project: Project, message: string): UmlResult => ({ project, output: message, isError: true })
const WHEN = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/

export function mindmapApply(p: Project, d: MindmapDiagram, input: Input): UmlResult {
  const roots = input.root !== undefined ? [input.root] : list<Input>(input.roots)
  if (!roots.length) return bad(p, 'give the centre of the map as `root` ({text, children: [...]}), or several as `roots`')
  const parentOf = new Map(d.branches.filter((b) => !b.rel).map((b) => [b.to, b.from]))
  const old = new Map(d.topics.map((t) => [`${parentOf.get(t.id) ?? ''}|${t.text}`, t]))
  const oldBranch = new Map(d.branches.filter((b) => !b.rel).map((b) => [`${b.from}|${b.to}`, b]))
  const topics: Topic[] = []
  const branches: Branch[] = []
  let err = ''
  const walk = (n: Input, parent: string, depth: number) => {
    if (err) return
    const text = str(n?.text)
    if (!text) {
      err = 'every topic needs a text'
      return
    }
    if (depth > 12) {
      err = 'the tree is too deep (12 levels at most)'
      return
    }
    for (const k of ['start', 'end'] as const) if (n[k] !== undefined && n[k] !== '' && !WHEN.test(str(n[k]))) err = `${k} of "${text}" is YYYY-MM-DD or YYYY-MM-DDTHH:mm`
    if (n.progress !== undefined && !(typeof n.progress === 'number' && n.progress >= 0 && n.progress <= 100)) err = `progress of "${text}" is a number from 0 to 100`
    if (err) return
    const had = old.get(`${parent}|${text}`)
    const base: Topic = had ?? newTopic(topics.length + 1, 0, 0)
    const t: Topic = {
      ...base,
      text,
      ...(n.memo !== undefined ? { memo: str(n.memo) } : {}),
      ...(n.start !== undefined ? { start: str(n.start) } : {}),
      ...(n.end !== undefined ? { end: str(n.end) } : {}),
      ...(n.progress !== undefined ? withProgress(base, n.progress) : {}),
    }
    topics.push(t)
    if (parent) branches.push(oldBranch.get(`${parent}|${t.id}`) ?? newBranch(parent, t.id))
    for (const c of list<Input>(n.children)) walk(c, t.id, depth + 1)
  }
  for (const r of roots) walk(r, '', 0)
  if (err) return bad(p, err)
  const find = (text: unknown) => topics.find((t) => t.text === str(text))
  const rels: Branch[] = []
  if (input.relations !== undefined) {
    for (const r of list<Input>(input.relations)) {
      const a = find(r.from)
      const b = find(r.to)
      if (!a || !b || a.id === b.id) return bad(p, `relation ${str(r.from)} → ${str(r.to)}: both ends must be different topics of the map`)
      if (!rels.some((x) => x.from === a.id && x.to === b.id)) rels.push(newRelation(a.id, b.id))
    }
  } else {
    const ids = new Set(topics.map((t) => t.id))
    rels.push(...d.branches.filter((b) => b.rel && ids.has(b.from) && ids.has(b.to)))
  }
  const next = tidyMindmap({ ...d, topics, branches: [...branches, ...rels] })
  return { project: { ...p, diagrams: p.diagrams.map((x) => (x.id === d.id ? next : x)) }, output: JSON.stringify({ ok: true, topics_in_diagram: topics.length, relations: rels.length, laid_out: true }) }
}
