import type { ActivityDiagram, ActivityFlow, ActivityKind, ActivityLane, ActivityNode } from '../../types'
import { lookOf } from '../../board/linePath'
import { tr } from '../../i18n'
import { uid } from '../../util'
import { normalizeNotes } from '../../board/noteData'

// The activity diagram's data: nodes (start, end, actions, decisions, bars) and the flows between them.

export const newActivityDiagram = (name: string): ActivityDiagram => ({ id: uid(), type: 'activity', name, nodes: [], flows: [], lanes: [], notes: [] })

export const KIND_NAME = (k: ActivityKind) =>
  ({ start: tr('開始'), end: tr('終了'), action: tr('アクション'), decision: tr('分岐・合流'), bar: tr('並行(分岐・合流バー)'), object: tr('オブジェクト') })[k]

export const newActivityNode = (n: number, kind: ActivityKind, x: number, y: number): ActivityNode => ({
  id: uid(),
  kind,
  label: kind === 'action' ? tr('アクション{n}', { n }) : '',
  vertical: false,
  stereotype: '',
  state: '',
  detail: '',
  x,
  y,
})

export const LANE_W = 280
export const LANE_H = 640

// A new lane goes right of the last one (same top and height), or at `at` when there is none yet.
export const newLane = (existing: ActivityLane[], at: { x: number; y: number }): ActivityLane => {
  const last = existing.reduce<ActivityLane | undefined>((a, l) => (!a || l.x + l.w > a.x + a.w ? l : a), undefined)
  return { id: uid(), detail: '', name: tr('担当{n}', { n: existing.length + 1 }), x: last ? last.x + last.w : at.x, y: last ? last.y : at.y, w: LANE_W, h: last ? last.h : LANE_H }
}

// Pulls a lane that is being moved or resized to the lanes beside it, like a magnet. Moving: its sides come edge to edge with theirs
// and its top lines up with theirs. Resizing (the grip is at the bottom right): its right side and its bottom come onto theirs.
export const SNAP = 16
export const snapLane = (l: ActivityLane, others: ActivityLane[], how: 'move' | 'resize'): Partial<ActivityLane> => {
  // The offset that brings `v` onto the nearest of `targets`, when close enough.
  const pull = (v: number, targets: number[]) =>
    targets.reduce<number | undefined>((best, t) => (Math.abs(t - v) <= SNAP && (best === undefined || Math.abs(t - v) < Math.abs(best)) ? t - v : best), undefined) ?? 0
  const sides = others.flatMap((o) => [o.x, o.x + o.w])
  if (how === 'resize')
    return {
      w: l.w + pull(l.x + l.w, sides),
      h:
        l.h +
        pull(
          l.y + l.h,
          others.map((o) => o.y + o.h),
        ),
    }
  const left = pull(l.x, sides)
  const right = pull(l.x + l.w, sides)
  // Whichever side is nearer to a neighbour's side pulls the lane.
  const dx = left !== 0 && (right === 0 || Math.abs(left) <= Math.abs(right)) ? left : right
  return {
    x: l.x + dx,
    y:
      l.y +
      pull(
        l.y,
        others.map((o) => o.y),
      ),
  }
}

// The lane a node lies in: the one that holds its centre.
export const laneOf = (lanes: ActivityLane[], n: { x: number; y: number }, size: { width: number; height: number }) => {
  const cx = n.x + size.width / 2
  const cy = n.y + size.height / 2
  return lanes.find((l) => cx >= l.x && cx <= l.x + l.w && cy >= l.y && cy <= l.y + l.h)
}

export const newFlow = (from: string, to: string, guard = ''): ActivityFlow => ({ id: uid(), detail: '', from, to, guard })

// Kinds that carry text.
export const hasLabel = (k: ActivityKind) => k === 'action' || k === 'decision' || k === 'object'

const KINDS: ActivityKind[] = ['start', 'end', 'action', 'decision', 'bar', 'object']

// Fills in what a stored activity diagram lacks (older or hand-written files).
export const normalizeActivityDiagram = (raw: Record<string, any>, base: { id: string; name: string }): ActivityDiagram => ({
  ...base,
  type: 'activity',
  nodes: (raw.nodes ?? []).map((n: Partial<ActivityNode>): ActivityNode => ({
    id: n.id ?? uid(),
    kind: KINDS.includes(n.kind as ActivityKind) ? (n.kind as ActivityKind) : 'action',
    label: n.label ?? '',
    vertical: !!n.vertical,
    stereotype: n.stereotype ?? '',
    state: n.state ?? '',
    detail: n.detail ?? '',
    x: n.x ?? 0,
    y: n.y ?? 0,
  })),
  flows: (raw.flows ?? []).map((f: Partial<ActivityFlow>): ActivityFlow => ({ id: f.id ?? uid(), detail: f.detail ?? '', from: f.from ?? '', to: f.to ?? '', guard: f.guard ?? '', ...lookOf(f) })),
  lanes: (raw.lanes ?? []).map((l: Partial<ActivityLane>, i: number): ActivityLane => ({
    id: l.id ?? uid(),
    detail: l.detail ?? '',
    name: l.name ?? '',
    x: l.x ?? i * LANE_W,
    y: l.y ?? 0,
    w: l.w ?? LANE_W,
    h: l.h ?? LANE_H,
  })),
  notes: normalizeNotes(raw.notes),
})
