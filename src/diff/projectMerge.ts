import { tr } from '../i18n'
import { migrate } from '../project'
import type { Project } from '../types'

// Merging two versions (branches) of a project with the state they were cut from (the base): a 3-way merge by the ids of the objects. What only one side
// changed is taken; what both changed in the same way is kept; what both changed differently is a conflict, to be settled one by one ('ours' keeps
// the target as it is, 'theirs' takes the source). Positions on the board (x, y, width, height) never conflict: the target's are kept.

export type Choice = 'ours' | 'theirs'
export interface Conflict {
  // Where it is (stable between the preview and the merge); the key of the choice.
  path: string
  // Where it is, for a person: "テーブル › customers › 列 › email › 型".
  title: string
  area: string
  base: string
  ours: string
  theirs: string
}
export interface MergeResult {
  merged: Project
  // The conflicts that were not settled by `choices` (the target's side stays for them).
  conflicts: Conflict[]
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v)
const eq = (a: unknown, b: unknown): boolean => {
  if (a === b) return true
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => eq(x, (b as unknown[])[i]))
  const ka = Object.keys(a as Obj).filter((k) => (a as Obj)[k] !== undefined)
  const kb = Object.keys(b as Obj).filter((k) => (b as Obj)[k] !== undefined)
  return ka.length === kb.length && ka.every((k) => eq((a as Obj)[k], (b as Obj)[k]))
}

const LAYOUT = new Set(['x', 'y', 'width', 'height', 'w', 'h'])
// What stays as the target has it.
const KEEP = new Set(['id', 'name', 'createdAt', 'updatedAt', 'stamps', 'version', 'schema'])
const AREA: Record<string, () => string> = {
  categories: () => tr('分類'),
  entities: () => tr('テーブル'),
  actors: () => tr('アクター'),
  useCases: () => tr('ユースケース'),
  diagrams: () => tr('図'),
  tasks: () => tr('タスク'),
  taskFields: () => tr('タスクの区分'),
  rules: () => tr('設計のルール'),
}

const keyOf = (v: unknown): string | undefined => {
  if (!isObj(v)) return undefined
  if (typeof v.id === 'string') return v.id
  if (typeof v.refId === 'string') return `ref:${v.refId}`
  if (typeof v.entityId === 'string') return `ent:${v.entityId}`
  return undefined
}
const keyed = (...arrays: unknown[][]): boolean =>
  arrays.every((a) => {
    const ks = a.map(keyOf)
    return ks.every((k) => k !== undefined) && new Set(ks).size === ks.length
  })
const nameOf = (v: unknown): string => {
  if (!isObj(v)) return ''
  for (const k of ['name', 'physicalName', 'logicalName', 'label', 'text']) if (typeof v[k] === 'string' && v[k]) return String(v[k]).slice(0, 40)
  return ''
}
const preview = (v: unknown): string => {
  if (v === undefined) return `(${tr('削除')})`
  const s = typeof v === 'string' ? v : JSON.stringify(v)
  return s.length > 200 ? s.slice(0, 200) + '…' : s
}

interface Ctx {
  choices: Record<string, Choice>
  conflicts: Conflict[]
}

function merge(b: unknown, o: unknown, t: unknown, path: string[], labels: string[], ctx: Ctx): unknown {
  if (eq(o, t)) return o
  if (eq(b, o)) return t
  if (eq(b, t)) return o
  const key = path[path.length - 1]
  if (isObj(o) && isObj(t) && (isObj(b) || b === undefined)) {
    const out: Obj = {}
    const base = (b ?? {}) as Obj
    for (const k of new Set([...Object.keys(o), ...Object.keys(t)])) {
      const v = merge(base[k], o[k], t[k], [...path, k], path.length === 0 && AREA[k] ? [AREA[k]()] : [...labels, ...(path.length > 0 && !isObj(o[k]) && !Array.isArray(o[k]) ? [k] : [])], ctx)
      if (v !== undefined) out[k] = v
    }
    return out
  }
  if (Array.isArray(o) && Array.isArray(t) && (Array.isArray(b) || b === undefined)) {
    const base = (b ?? []) as unknown[]
    if (keyed(o, t, base)) {
      const bm = new Map(base.map((x) => [keyOf(x)!, x]))
      const om = new Map(o.map((x) => [keyOf(x)!, x]))
      const tm = new Map(t.map((x) => [keyOf(x)!, x]))
      const out: unknown[] = []
      for (const k of [...om.keys(), ...[...tm.keys()].filter((x) => !om.has(x))]) {
        const name = nameOf(om.get(k) ?? tm.get(k) ?? bm.get(k))
        const v = merge(bm.get(k), om.get(k), tm.get(k), [...path, k], [...labels, name || k], ctx)
        if (v !== undefined) out.push(v)
      }
      return out
    }
    // Lists of plain values (ids, names): what the other side added or removed is applied to ours.
    if ([...o, ...t, ...base].every((x) => typeof x === 'string' || typeof x === 'number')) {
      const removed = new Set(base.filter((x) => !t.includes(x)))
      const added = t.filter((x) => !base.includes(x) && !o.includes(x))
      return [...o.filter((x) => !removed.has(x) || !base.includes(x)), ...added]
    }
  }
  if (typeof key === 'string' && LAYOUT.has(key)) return o
  const pathKey = path.join('/')
  const choice = ctx.choices[pathKey]
  if (choice === 'theirs') return t
  if (choice === 'ours') return o
  ctx.conflicts.push({ path: pathKey, title: labels.join(' › ') || path.join(' › '), area: labels[0] ?? '', base: preview(b), ours: preview(o), theirs: preview(t) })
  return o
}

// `base`: the state both were cut from; `ours`: the target; `theirs`: the source that is merged in.
export function mergeProjects(base: Project, ours: Project, theirs: Project, choices: Record<string, Choice> = {}): MergeResult {
  const ctx: Ctx = { choices, conflicts: [] }
  const pick = (p: Project) => Object.fromEntries(Object.entries(p).filter(([k]) => !KEEP.has(k)))
  const m = merge(pick(base), pick(ours), pick(theirs), [], [], ctx) as Obj
  const merged = migrate({ ...ours, ...m } as unknown as Record<string, any>)
  return { merged, conflicts: ctx.conflicts }
}
