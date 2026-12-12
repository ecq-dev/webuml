import type { StateDiagram, StateKind, StateNode, StateTransition } from '../../types'
import { lookOf } from '../../board/linePath'
import { tr } from '../../i18n'
import { uid } from '../../util'
import { normalizeNotes } from '../../board/noteData'

// The usual size of a box with no size of its own.
export const NODE_SIZE = { width: 140, height: 44 }

// The state machine diagram's data: states (with what they do inside) and the transitions between them.

export const newStateDiagram = (name: string): StateDiagram => ({ id: uid(), type: 'state', name, states: [], transitions: [], notes: [] })

export const KIND_NAME = (k: StateKind) => ({ state: tr('状態'), initial: tr('開始'), final: tr('終了'), choice: tr('分岐(選択)'), fork: tr('フォーク'), join: tr('ジョイン') })[k]

export const newStateNode = (n: number, kind: StateKind, x: number, y: number): StateNode => ({
  id: uid(),
  detail: '',
  kind,
  name: kind === 'state' ? tr('状態{n}', { n }) : '',
  activities: '',
  w: 0,
  h: 0,
  x,
  y,
})

export const newTransition = (from: string, to: string): StateTransition => ({ id: uid(), detail: '', from, to, trigger: '', guard: '', action: '' })

// Whether a kind has a name and inner activities.
export const hasName = (k: StateKind) => k === 'state'

// The text on a transition: `event [guard] / action`.
export const transitionLabel = (t: Pick<StateTransition, 'trigger' | 'guard' | 'action'>) =>
  [t.trigger.trim(), t.guard.trim() && `[${t.guard.trim()}]`, t.action.trim() && `/ ${t.action.trim()}`].filter(Boolean).join(' ')

// The non-empty lines of the activities text.
export const activityLines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)

const KINDS: StateKind[] = ['state', 'initial', 'final', 'choice', 'fork', 'join']
export const isBar = (k: StateKind) => k === 'fork' || k === 'join'

// Fills in what a stored state diagram lacks (older or hand-written files).
export const normalizeStateDiagram = (raw: Record<string, any>, base: { id: string; name: string }): StateDiagram => ({
  ...base,
  type: 'state',
  states: (raw.states ?? []).map((s: Partial<StateNode>): StateNode => ({
    id: s.id ?? uid(),
    detail: s.detail ?? '',
    kind: KINDS.includes(s.kind as StateKind) ? (s.kind as StateKind) : 'state',
    name: s.name ?? '',
    activities: s.activities ?? '',
    w: s.w ?? 0,
    h: s.h ?? 0,
    x: s.x ?? 0,
    y: s.y ?? 0,
  })),
  transitions: (raw.transitions ?? []).map((t: Partial<StateTransition>): StateTransition => ({
    id: t.id ?? uid(),
    detail: t.detail ?? '',
    from: t.from ?? '',
    to: t.to ?? '',
    trigger: t.trigger ?? '',
    guard: t.guard ?? '',
    action: t.action ?? '',
    ...lookOf(t),
  })),
  notes: normalizeNotes(raw.notes),
})
