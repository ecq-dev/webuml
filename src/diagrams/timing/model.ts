import { normalizeNotes } from '../../board/noteData'
import { tr } from '../../i18n'
import type { TimingDiagram, TimingLine, TimingMarker, TimingMessage } from '../../types'
import { uid } from '../../util'

// The timing diagram's data: lifelines, each going through its states along one time axis, and the messages between them at a moment.

export const newTimingDiagram = (name: string): TimingDiagram => ({ id: uid(), type: 'timing', name, ticks: 10, unit: '', lines: [], messages: [], notes: [] })

export const newTimingLine = (n: number, x: number, y: number): TimingLine => ({ id: uid(), detail: '', name: tr('ライフライン{n}', { n }), states: `${tr('待機')}\n${tr('処理中')}`, changes: [], x, y })
export const newTimingMessage = (from: string, to: string): TimingMessage => ({ id: uid(), detail: '', from, to, at: 1, label: '' })

// Its states, from top to bottom.
export const statesOf = (l: Pick<TimingLine, 'states'>) => l.states.split('\n').map((s) => s.trim()).filter(Boolean)

// Editing the states one by one. The changes follow a renamed state; those into a removed state go with it.
const withStates = (l: TimingLine, list: string[]): TimingLine => ({ ...l, states: list.join('\n') })
// A new state at the bottom, or right after the state `after`.
export function addState(l: TimingLine, after?: number): TimingLine {
  const list = statesOf(l)
  let n = list.length + 1
  while (list.includes(tr('状態{n}', { n }))) n++
  const at = after === undefined ? list.length : after + 1
  return withStates(l, [...list.slice(0, at), tr('状態{n}', { n }), ...list.slice(at)])
}
export function renameState(l: TimingLine, i: number, name: string): TimingLine {
  const list = statesOf(l)
  const old = list[i]
  name = name.trim()
  // An empty name, or one another state has, is not taken (the panel keeps what is being typed until it is one).
  if (old === undefined || !name || name.includes('\n') || list.some((x, j) => j !== i && x === name)) return l
  const next = [...list]
  next[i] = name
  return { ...l, states: next.join('\n'), changes: l.changes.map((c) => (c.state === old ? { ...c, state: name } : c)) }
}
export function removeState(l: TimingLine, i: number): TimingLine {
  const list = statesOf(l)
  const old = list[i]
  return { ...withStates(l, list.filter((_, j) => j !== i)), changes: l.changes.filter((c) => c.state !== old) }
}
export function moveState(l: TimingLine, i: number, by: -1 | 1): TimingLine {
  const list = statesOf(l)
  const j = i + by
  if (j < 0 || j >= list.length) return l
  const next = [...list]
  ;[next[i], next[j]] = [next[j], next[i]]
  return withStates(l, next)
}

// The state at a moment: the last change up to then, or the first state.
export function stateAt(l: Pick<TimingLine, 'states' | 'changes'>, at: number): string {
  const list = statesOf(l)
  const last = [...l.changes].filter((c) => c.at <= at && list.includes(c.state)).sort((a, b) => b.at - a.at)[0]
  return last?.state ?? list[0] ?? ''
}

// The line entering a state at a moment. A change that changes nothing is not kept.
export function withState(l: TimingLine, at: number, state: string): TimingLine {
  const changes = l.changes.filter((c) => c.at !== at)
  const before = stateAt({ states: l.states, changes }, at - 1)
  return { ...l, changes: (at > 0 ? state !== before : state !== statesOf(l)[0]) ? [...changes, { at, state }].sort((a, b) => a.at - b.at) : changes }
}

export const normalizeTimingDiagram = (raw: Record<string, any>, base: { id: string; name: string }): TimingDiagram => ({
  ...base,
  type: 'timing',
  ticks: Number.isFinite(raw.ticks) && raw.ticks > 0 ? raw.ticks : 10,
  unit: typeof raw.unit === 'string' ? raw.unit : '',
  lines: (raw.lines ?? []).map(
    (l: Partial<TimingLine>): TimingLine => ({
      id: l.id ?? uid(),
      detail: l.detail ?? '',
      name: l.name ?? '',
      states: l.states ?? '',
      changes: (Array.isArray(l.changes) ? l.changes : []).flatMap((c) => (typeof c?.at === 'number' && typeof c.state === 'string' ? [{ at: c.at, state: c.state }] : [])),
      x: l.x ?? 0,
      y: l.y ?? 0,
    }),
  ),
  messages: (raw.messages ?? []).map((m: Partial<TimingMessage>): TimingMessage => ({ id: m.id ?? uid(), detail: m.detail ?? '', from: m.from ?? '', to: m.to ?? '', at: typeof m.at === 'number' ? m.at : 0, ...(typeof m.until === 'number' && typeof m.at === 'number' && m.until > m.at ? { until: m.until } : {}), label: m.label ?? '' })),
  ...(Array.isArray(raw.markers) && raw.markers.length
    ? { markers: raw.markers.flatMap((m: Partial<TimingMarker>) => (typeof m?.at === 'number' && Number.isFinite(m.at) ? [{ id: m.id ?? uid(), at: Math.max(0, m.at), label: m.label ?? '', ...(m.dashed ? { dashed: true } : {}) }] : [])) }
    : {}),
  notes: normalizeNotes(raw.notes),
})

export const newTimingMarker = (at: number): TimingMarker => ({ id: uid(), at, label: '' })
