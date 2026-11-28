import { useReactFlow } from '@xyflow/react'
import type { IconItem } from './IconBar'
import { tr } from '../i18n'

// Lining up several chosen boxes: their left edges, centres, right edges, tops, middles or bottoms;
// and spreading them out with the same gap between each, left to right or top to bottom.

export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'spreadX' | 'spreadY'
export type AlignRect = { id: string; x: number; y: number; w: number; h: number }

// Where each box goes (only those that move). Edges line up on the outermost box; centres and middles on the middle of them all.
// Spreading keeps the two outermost boxes where they are and puts the others between them with equal gaps (three boxes or more).
export function alignMoves(rects: AlignRect[], how: Align): Map<string, { x: number; y: number }> {
  const moves = new Map<string, { x: number; y: number }>()
  if (rects.length < 2) return moves
  const left = Math.min(...rects.map((r) => r.x))
  const right = Math.max(...rects.map((r) => r.x + r.w))
  const top = Math.min(...rects.map((r) => r.y))
  const bottom = Math.max(...rects.map((r) => r.y + r.h))
  // The place of each box along one axis when the free room is shared out evenly between them.
  const spread = (pos: (r: AlignRect) => number, len: (r: AlignRect) => number, from: number, to: number) => {
    const order = [...rects].sort((a, b) => pos(a) + len(a) / 2 - (pos(b) + len(b) / 2))
    const gap = (to - from - order.reduce((sum, r) => sum + len(r), 0)) / (order.length - 1)
    const at = new Map<string, number>()
    let p = from
    for (const r of order) {
      at.set(r.id, Math.round(p))
      p += len(r) + gap
    }
    return at
  }
  const xs =
    how === 'spreadX' && rects.length > 2
      ? spread(
          (r) => r.x,
          (r) => r.w,
          left,
          right,
        )
      : null
  const ys =
    how === 'spreadY' && rects.length > 2
      ? spread(
          (r) => r.y,
          (r) => r.h,
          top,
          bottom,
        )
      : null
  for (const r of rects) {
    const x = xs ? xs.get(r.id)! : how === 'left' ? left : how === 'right' ? right - r.w : how === 'center' ? Math.round((left + right) / 2 - r.w / 2) : r.x
    const y = ys ? ys.get(r.id)! : how === 'top' ? top : how === 'bottom' ? bottom - r.h : how === 'middle' ? Math.round((top + bottom) / 2 - r.h / 2) : r.y
    if (x !== r.x || y !== r.y) moves.set(r.id, { x, y })
  }
  return moves
}

const ICONS: { how: Align; label: string; path: string }[] = [
  { how: 'left', label: tr('左揃え'), path: 'M4 4v16 M8 7h10v4H8z M8 14h6v4H8z' },
  { how: 'center', label: tr('左右中央揃え'), path: 'M12 3v18 M6 7h12v4H6z M8 14h8v4H8z' },
  { how: 'right', label: tr('右揃え'), path: 'M20 4v16 M6 7h10v4H6z M10 14h6v4h-6z' },
  { how: 'top', label: tr('上揃え'), path: 'M4 4h16 M7 8h4v10H7z M14 8h4v6h-4z' },
  { how: 'middle', label: tr('上下中央揃え'), path: 'M3 12h18 M7 6h4v12H7z M14 8h4v8h-4z' },
  { how: 'bottom', label: tr('下揃え'), path: 'M4 20h16 M7 6h4v10H7z M14 10h4v6h-4z' },
  { how: 'spreadX', label: tr('左右に等間隔'), path: 'M4 4v16 M20 4v16 M10 8h4v8h-4z' },
  { how: 'spreadY', label: tr('上下に等間隔'), path: 'M4 4h16 M4 20h16 M8 10h8v4H8z' },
]

// The icons for the bubble of several chosen boxes. `apply` is given where the boxes that move go, keyed by their
// React Flow node id (memos included, as `note:…`).
export function useAlignItems(ids: Set<string>, apply: (moves: Map<string, { x: number; y: number }>) => void): IconItem[] {
  const { getInternalNode } = useReactFlow()
  if (ids.size < 2) return []
  // Spreading needs a box between the two outermost ones.
  return ICONS.filter((i) => ids.size > 2 || !i.how.startsWith('spread')).map((i) => ({
    key: `align-${i.how}`,
    label: i.label,
    path: i.path,
    onClick: () => {
      const rects = [...ids].flatMap<AlignRect>((id) => {
        const n = getInternalNode(id)
        return n ? [{ id, x: n.internals.positionAbsolute.x, y: n.internals.positionAbsolute.y, w: n.measured.width ?? 0, h: n.measured.height ?? 0 }] : []
      })
      const moves = alignMoves(rects, i.how)
      if (moves.size) apply(moves)
    },
  }))
}
