import { erModel } from './diagrams/er/def'
import { pruneLinks } from './diagrams/links'
import { MODELS, modelOf } from './diagrams/models'
import { tr } from './i18n'
import type { Diagram, Entity, Note, ObjStyle, Project } from './types'
import { uid } from './util'
import { noteNodeId } from './board/noteData'
import { LEGACY_COLORS } from './diagrams/mindmap/model'
import { isColor, normalizeStyles } from './style/styles'
import { normalizeDocs } from './docs/normalize'

// Project files: creating, reading (with older formats) and parsing.

// Revision of the stored format (inside `version: 2`). When stored data changes shape, raise it and add a step below;
// a file is brought up to date by running, in order, every step newer than the revision it was saved with.
export const SCHEMA = 3
// The longest design rules text of a project.
export const MAX_RULES = 8000
const STEPS: { to: number; run: (raw: Record<string, any>) => Record<string, any> }[] = [
  // 3: the memos of every diagram are in `notes` (use case diagrams had `ucNotes`) and point at plain ids.
  {
    to: 3,
    run: (raw) => ({
      ...raw,
      diagrams: (raw.diagrams ?? []).map((d: Record<string, any>) => {
        if (!('ucNotes' in d)) return d
        const { ucNotes, ...rest } = d
        return { ...rest, notes: rest.notes ?? ucNotes }
      }),
    }),
  },
]
const upgrade = (raw: Record<string, any>) => STEPS.reduce((acc, s) => (s.to > (raw.schema ?? 2) ? s.run(acc) : acc), raw)

// Kinds of diagram this app no longer has: files that hold them still open, without those diagrams.
const REMOVED_KINDS = ['gantt']
const isRemoved = (d: any) => REMOVED_KINDS.includes(d?.type)

// Whether stored data was written by a newer release than this one: a higher revision, or a kind of diagram this release does not know.
// Reading it would turn those diagrams into empty ER diagrams, and saving would then lose them.
export const isFromNewerApp = (raw: Record<string, any>) => {
  const diagrams: Record<string, any>[] = Array.isArray(raw?.diagrams) ? raw.diagrams : []
  return raw?.schema > SCHEMA || diagrams.some((d) => typeof d?.type === 'string' && d.type !== '' && !isRemoved(d) && !modelOf(d.type))
}

// Fills in anything a stored diagram lacks; a diagram with no kind at all (the oldest files) is an ER diagram.
export function normalizeDiagram(raw: Record<string, any>): Diagram {
  const name = typeof raw.name === 'string' ? raw.name : tr('無題')
  const base = { id: raw.id ?? uid(), name }
  const d = (modelOf(raw.type) ?? erModel).normalize(raw, base)
  const styles = { ...legacyStyles(raw), ...normalizeStyles(raw.styles) }
  // Memos once held a colour of their own; it is a style now.
  const notes = d.notes.map(({ color: _c, ...n }: Note & { color?: string }) => n as Note)
  const { styles: _s, docs: _d, ...rest } = d as Diagram
  // The colour fields they once had are styles now (see legacyStyles).
  for (const k of ['placements', 'nodes'] as const) if (Array.isArray((rest as any)[k])) (rest as any)[k] = (rest as any)[k].map(({ bgColor: _b, ...x }: any) => x)
  const docs = normalizeDocs(raw.docs)
  return { ...rest, notes, ...(Object.keys(styles).length ? { styles } : {}), ...(Object.keys(docs).length ? { docs } : {}) } as Diagram
}

// Colours older files hold on the objects themselves (a memo's colour, a mind map topic's branch colour 1-6) as styles.
function legacyStyles(raw: Record<string, any>): Record<string, ObjStyle> {
  const out: Record<string, ObjStyle> = {}
  for (const n of Array.isArray(raw.notes) ? raw.notes : []) if (n && typeof n.id === 'string' && isColor(n.color)) out[noteNodeId(n.id)] = { fill: n.color, stroke: n.color }
  // ER placements and activity nodes held a background colour too.
  for (const list of [raw.placements, raw.nodes]) {
    for (const x of Array.isArray(list) ? list : []) {
      const id = typeof x?.entityId === 'string' ? x.entityId : x?.id
      if (typeof id === 'string' && isColor(x.bgColor)) out[id] = { fill: x.bgColor }
    }
  }
  if (raw.type === 'mindmap') {
    const branches: { id?: string; to?: string }[] = Array.isArray(raw.branches) ? raw.branches : []
    for (const t of Array.isArray(raw.topics) ? raw.topics : []) {
      const c = LEGACY_COLORS[Number.isInteger(t?.color) ? t.color : 0]
      if (!c || typeof t.id !== 'string') continue
      out[t.id] = { fill: c, stroke: c }
      for (const b of branches) if (b.to === t.id && typeof b.id === 'string') out[b.id] = { stroke: c }
    }
  }
  return out
}

export const newProject = (name: string): Project => ({
  version: 2,
  schema: SCHEMA,
  id: uid(),
  name,
  createdAt: Date.now(),
  updatedAt: Date.now(),
  categories: [],
  entities: [],
  actors: [],
  useCases: [],
  diagrams: [MODELS[0].create(tr('ER図1'))],
})

// Accepts the current format and the v1 prototype format (single implicit diagram).
export function migrate(raw: Record<string, any>): Project {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.entities) || typeof raw.name !== 'string') {
    throw new Error(tr('.webuml ファイルではありません'))
  }
  if (isFromNewerApp(raw)) throw new Error(tr('新しいバージョンのWebUMLで作られたファイルです。アプリを更新してから開いてください'))
  let p: Project
  if (raw.version === 2) {
    raw = upgrade(raw)
    p = { ...raw, categories: raw.categories ?? [], diagrams: Array.isArray(raw.diagrams) ? raw.diagrams : [] } as Project
  } else {
    const entities: Entity[] = raw.entities.map((e: Record<string, any>) => {
      const { x: _x, y: _y, ...rest } = e
      return { kind: 'table', categoryId: null, comment: '', ...rest, columns: e.columns ?? [] } as Entity
    })
    p = {
      version: 2,
      id: raw.id ?? uid(),
      name: raw.name,
      createdAt: raw.createdAt ?? Date.now(),
      updatedAt: raw.updatedAt ?? Date.now(),
      categories: [],
      entities,
      actors: [],
      useCases: [],
      diagrams: [
        {
          ...erModel.create(tr('ER図1')),
          placements: raw.entities.map((e: Record<string, any>) => ({ entityId: e.id, x: e.x ?? 0, y: e.y ?? 0 })),
          relations: raw.relations ?? [],
        },
      ],
    }
  }
  p = { ...p, schema: SCHEMA, diagrams: p.diagrams.filter((d) => !isRemoved(d)).map(normalizeDiagram) }
  if (typeof p.rules !== 'string' || !p.rules.trim()) delete p.rules
  else p = { ...p, rules: p.rules.slice(0, MAX_RULES) }
  if (!p.diagrams.length) p = { ...p, diagrams: [MODELS[0].create(tr('ER図1'))] }
  // Data shared by the diagrams of a kind (tables, actors…) is made whole by that kind.
  return pruneLinks(MODELS.reduce((acc, m) => (m.normalizeProject ? m.normalizeProject(acc) : acc), p))
}

export function parseProject(text: string): Project {
  return { ...migrate(JSON.parse(text)), id: uid(), updatedAt: Date.now() }
}
