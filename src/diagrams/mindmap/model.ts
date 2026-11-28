import type { Branch, MindmapDiagram, Topic } from '../../types'
import { tr } from '../../i18n'
import { uid } from '../../util'
import { normalizeNotes } from '../../board/noteData'

// The mind map's data: topics and the branches (parent to child) between them. A topic with no parent is a centre.
// A branch with `rel` is a relation line: it joins any two topics and is not part of the tree (no parent, no loop rule).
export const trunk = (branches: Branch[]) => branches.filter((b) => !b.rel)

export const newMindmapDiagram = (name: string): MindmapDiagram => ({ id: uid(), type: 'mindmap', name, topics: [], branches: [], notes: [] })

// The six branch colours older files hold as 1-6 (read into styles, see project.ts).
export const LEGACY_COLORS = ['', '#e5534b', '#e8912d', '#c9a400', '#3fa34d', '#2f81f7', '#a371f7']

export const newTopic = (n: number, x: number, y: number): Topic => ({ id: uid(), text: tr('トピック{n}', { n }), x, y, memo: '', start: '', end: '', done: false, progress: 0, doneAt: 0 })

// A planned date is 'YYYY-MM-DD' (the whole day) or 'YYYY-MM-DDTHH:mm'.
const WHEN = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/
const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
export const splitWhen = (w: string) => ({ date: w.slice(0, 10), time: w.slice(11, 16) })
export const joinWhen = (date: string, time: string) => (date ? (time ? `${date}T${time}` : date) : '')

// Where a topic stands today: done; late (the planned finish has passed); today (it is planned to start today); or nothing to flag.
// A date with no time runs to the end of that day.
// A finished topic fades over a week and then goes out of sight (it stays in the data and in the finder).
export const WEEK = 7 * 24 * 60 * 60 * 1000
// 0 when just finished, 1 when a week has passed.
export const fadeOf = (t: Pick<Topic, 'done' | 'doneAt'>, now: number = Date.now()) => (t.done && t.doneAt ? Math.min(1, Math.max(0, (now - t.doneAt) / WEEK)) : 0)
// Topics out of sight: finished for over a week, and with every topic below them out of sight too (an open task keeps its parents on the map).
export const hiddenIds = (topics: Topic[], all: Branch[], now: number = Date.now()): Set<string> => {
  const branches = trunk(all)
  const out = new Set<string>()
  const old = (t: Topic) => t.done && t.doneAt > 0 && now - t.doneAt > WEEK
  const gone = (id: string, seen: Set<string>): boolean => {
    const t = topics.find((x) => x.id === id)
    if (!t || seen.has(id)) return false
    const next = new Set(seen).add(id)
    return old(t) && branches.filter((b) => b.from === id).every((b) => gone(b.to, next))
  }
  for (const t of topics) if (gone(t.id, new Set())) out.add(t.id)
  return out
}

// Setting 100 finishes a topic; taking it back from 100 reopens it. Finishing sets 100.
export const withProgress = (t: Pick<Topic, 'done' | 'doneAt'>, progress: number, now: number = Date.now()): Pick<Topic, 'progress' | 'done' | 'doneAt'> => {
  const p = Math.min(100, Math.max(0, Math.round(progress)))
  return { progress: p, done: p === 100, doneAt: p === 100 ? (t.done && t.doneAt ? t.doneAt : now) : 0 }
}
export const withDone = (t: Pick<Topic, 'progress'>, done: boolean, now: number = Date.now()) =>
  done ? withProgress({ done: false, doneAt: 0 }, 100, now) : { progress: t.progress === 100 ? 0 : t.progress, done: false, doneAt: 0 }

export type Standing = 'done' | 'late' | 'today' | undefined
export const standing = (t: Pick<Topic, 'start' | 'end' | 'done'>, now: Date = new Date()): Standing => {
  if (t.done) return 'done'
  if (t.end && new Date(t.end.length > 10 ? t.end : `${t.end}T23:59:59.999`).getTime() < now.getTime()) return 'late'
  if (t.start && t.start.slice(0, 10) === day(now)) return 'today'
  return undefined
}

export const newBranch = (from: string, to: string): Branch => ({ id: uid(), detail: '', from, to })
export const newRelation = (from: string, to: string): Branch => ({ ...newBranch(from, to), rel: true })

// Whether `id` is `of` itself or one of its ancestors.
export const isAncestor = (all: Branch[], id: string, of: string): boolean => {
  const branches = trunk(all)
  const seen = new Set<string>()
  for (let cur: string | undefined = of; cur && !seen.has(cur); cur = branches.find((b) => b.to === cur)?.from) {
    if (cur === id) return true
    seen.add(cur)
  }
  return false
}

// The topics with no parent (the centres), and the children of a topic, in the order they lie top to bottom.
export const rootsOf = (d: Pick<MindmapDiagram, 'topics' | 'branches'>) => d.topics.filter((t) => !trunk(d.branches).some((b) => b.to === t.id)).sort((a, b) => a.y - b.y)
export const childrenOf = (d: Pick<MindmapDiagram, 'topics' | 'branches'>, id: string) =>
  trunk(d.branches)
    .filter((b) => b.from === id)
    .flatMap((b) => d.topics.filter((t) => t.id === b.to))
    .sort((a, b) => a.y - b.y)

// Fills in what a stored mind map lacks (older or hand-written files); a second parent or a loop is dropped (a relation line may join any two topics, once).
export const normalizeMindmapDiagram = (raw: Record<string, any>, base: { id: string; name: string }): MindmapDiagram => {
  const topics: Topic[] = (raw.topics ?? []).map((t: Partial<Topic>): Topic => ({
    id: t.id ?? uid(),
    text: t.text ?? '',
    x: t.x ?? 0,
    y: t.y ?? 0,
    memo: t.memo ?? '',
    start: WHEN.test(t.start ?? '') ? t.start! : '',
    end: WHEN.test(t.end ?? '') ? t.end! : '',
    done: t.done === true,
    progress: t.done === true ? 100 : Number.isFinite(t.progress) ? Math.min(99, Math.max(0, Math.round(t.progress!))) : 0,
    doneAt: t.done === true && Number.isFinite(t.doneAt) ? t.doneAt! : 0,
  }))
  const ids = new Set(topics.map((t) => t.id))
  const branches: Branch[] = []
  for (const b of (raw.branches ?? []) as Partial<Branch>[]) {
    if (!b.from || !b.to || !ids.has(b.from) || !ids.has(b.to)) continue
    if (b.rel === true) {
      if (b.from === b.to || branches.some((x) => (x.from === b.from && x.to === b.to) || (x.from === b.to && x.to === b.from))) continue
      branches.push({ id: b.id ?? uid(), detail: b.detail ?? '', from: b.from, to: b.to, rel: true })
      continue
    }
    if (branches.some((x) => !x.rel && x.to === b.to) || isAncestor(branches, b.to, b.from)) continue
    branches.push({ id: b.id ?? uid(), detail: b.detail ?? '', from: b.from, to: b.to })
  }
  return { ...base, type: 'mindmap', topics, branches, notes: normalizeNotes(raw.notes) }
}
