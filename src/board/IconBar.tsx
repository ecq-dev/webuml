import { useEffect, useRef, useState } from 'react'
import { isTyping } from './keys'
import { tr } from '../i18n'
import { ColorPanel, useObjectStyles } from '../style/ObjectStyle'
import { useDocs } from '../docs/DocContext'

// Most icons in a row, and the size one takes (px) with its gap.
const PER_ROW = 6
const ICON_W = 58
const ICON_H = 56

// Every icon bar numbers the same things the same way, so a number can be learned once: 1 edit, 2 colour, 3 duplicate, 5 memo. A bar without
// one of them leaves its number unused. Everything else follows as 6, 7, 8, 9. Delete (or take it off the diagram) comes last, as 0.
// Pressing the number does what the icon does. Where several bars are open, the newest answers.
const KEYS = '1234567890'
const STANDARD = ['edit', 'paint', 'copy', 'delete', 'memo'] as const
export type StandardIcon = (typeof STANDARD)[number]
// The keys the boards give their own icons for these (an item may also say so with `std`).
const STANDARD_OF: Record<string, StandardIcon> = {
  edit: 'edit',
  editTable: 'edit',
  label: 'edit',
  dup: 'copy',
  duplicate: 'copy',
  del: 'delete',
  remove: 'delete',
  detach: 'delete',
  memo: 'memo',
  note: 'memo',
}
const bars: object[] = []

export type IconItem = { key: string; label: string; path: string; onClick: () => void; disabled?: boolean; on?: boolean; std?: StandardIcon }

// The icons in the order of their numbers (the standard ones first, at their fixed numbers), each with its number. The colour icon is `item: null`.
export function numbered(items: IconItem[], paint: boolean, hold = false): { item: IconItem | null; num: string }[] {
  // The bar a long press opens has numbers of its own: 1 colour, 2 memo, F2 edit (Enter, anywhere), F3 Markdown (the key that opens it anywhere), the rest from 3, and 0 delete.
  if (hold) {
    const kind = (it: IconItem) => (it.key === 'doc' ? 'doc' : (it.std ?? STANDARD_OF[it.key]))
    const memo = items.find((it) => kind(it) === 'memo')
    const doc = items.find((it) => kind(it) === 'doc')
    const edit = items.find((it) => kind(it) === 'edit')
    const del = items.find((it) => kind(it) === 'delete')
    const rest = items.filter((it) => it !== memo && it !== doc && it !== edit && it !== del)
    const out: { item: IconItem | null; num: string }[] = []
    if (paint) out.push({ item: null, num: '1' })
    if (memo) out.push({ item: memo, num: '2' })
    if (edit) out.push({ item: edit, num: 'F2' })
    if (doc) out.push({ item: doc, num: 'F3' })
    rest.forEach((it, i) => out.push({ item: it, num: '3456789'[i] ?? '' }))
    if (del) out.push({ item: del, num: '0' })
    return out
  }
  const taken = new Map<StandardIcon, IconItem | null>()
  const rest: IconItem[] = []
  if (paint) taken.set('paint', null)
  for (const it of items) {
    const std = it.std ?? STANDARD_OF[it.key]
    if (std && std !== 'paint' && !taken.has(std)) taken.set(std, it)
    else rest.push(it)
  }
  const out: { item: IconItem | null; num: string }[] = []
  const del = taken.get('delete')
  STANDARD.forEach((std, i) => std !== 'delete' && taken.has(std) && out.push({ item: taken.get(std)!, num: KEYS[i] }))
  // 0 is the delete icon's when the bar has one.
  rest.forEach((it, i) => out.push({ item: it, num: (del ? '6789' : '67890')[i] ?? '' }))
  if (del) out.push({ item: del, num: '0' })
  return out
}

// The end dots of a chosen arrow (`.grip.on`) must stay reachable: when a bar lies over one, it moves up clear of it.
// Returns the ref to put on the bar and how far (px) to lift it. The dots appear a moment after the arrow is chosen, so it looks a few times.
export function useClearOfGrips(x: number, y: number, key: number) {
  const bar = useRef<HTMLDivElement>(null)
  const [lift, setLift] = useState(0)
  useEffect(() => {
    setLift(0)
    const look = () => {
      const r = bar.current?.getBoundingClientRect()
      if (!r) return
      let up = 0
      document.querySelectorAll('.grip.on').forEach((g) => {
        const b = g.getBoundingClientRect()
        if (b.right > r.left - 4 && b.left < r.right + 4 && b.bottom > r.top - 4 && b.top < r.bottom + 4) up = Math.max(up, r.bottom - b.top + 8)
      })
      if (up && r.top - up >= 8) setLift((l) => l + up)
    }
    const t = [60, 200, 450].map((ms) => setTimeout(look, ms))
    return () => t.forEach(clearTimeout)
  }, [x, y, key])
  return [bar, lift] as const
}

// Icon choices with a short caption: what can be done to the chosen object.
// With `paint` (the ids of the chosen objects), a colour icon is added that opens the colour panel (`line`: for lines, which have no background; `fillOnly`: for parts that only have a background, such as a table column).
export function IconBar({
  x,
  y,
  items,
  paint,
  line,
  fillOnly,
  noColor,
  hold,
}: {
  x: number
  y: number
  items: IconItem[]
  paint?: string[]
  line?: boolean
  fillOnly?: boolean
  // No colour icon (the objects' colours are changed from the bar a long press opens); `paint` still says which object is chosen.
  noColor?: boolean
  // The bar a long press opens (its own numbers).
  hold?: boolean
  // Letting go is done by pressing anywhere else, so there is no icon for it (callers may still pass these).
  onClose?: () => void
  noClose?: boolean
}) {
  const [palette, setPalette] = useState(false)
  const { styles } = useObjectStyles()
  const shown = paint?.length ? styles[paint[0]] : undefined
  const { select: selectDoc } = useDocs()
  // One chosen object (not a memo, nor a part of a box such as a table column) is the one the detail pane shows.
  const docId = paint?.length === 1 && !fillOnly && !paint[0].startsWith('note:') ? paint[0] : null
  useEffect(() => {
    if (docId) selectDoc(docId)
  }, [docId, selectDoc])
  const [bar, lift] = useClearOfGrips(x, y, items.length)
  const me = useRef({})
  const paletteOpen = useRef(false)
  paletteOpen.current = palette
  const latest = useRef<Record<string, (() => void) | undefined>>({})
  const order = numbered(items, !!paint && !noColor, hold)
  // What each number does now.
  latest.current = Object.fromEntries(order.filter((o) => o.num).map((o) => [o.num, o.item ? (o.item.disabled ? undefined : o.item.onClick) : () => setPalette((v) => !v)]))
  // F2 is the edit icon's key (Enter's twin) whatever its number is.
  const editItem = order.find((o) => o.item && (o.item.std ?? STANDARD_OF[o.item.key]) === 'edit')?.item
  if (editItem && !latest.current.F2) latest.current.F2 = editItem.disabled ? undefined : editItem.onClick
  useEffect(() => {
    const id = me.current
    bars.push(id)
    const onKey = (e: KeyboardEvent) => {
      if (paletteOpen.current || bars[bars.length - 1] !== id || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing) return
      // F2 (edit) and F3 (Markdown) work anywhere (shortcuts.ts); while this bar is open they are the bar's own icons, so they are taken here first.
      const f2 = e.key === 'F2' || e.key === 'F3'
      // The function keys are read in the capture phase, the numbers as before (in the bubble phase).
      if (f2 !== (e.eventPhase === Event.CAPTURING_PHASE)) return
      if (!f2 && (e.key.length !== 1 || !KEYS.includes(e.key))) return
      const el = e.target as HTMLElement
      if (!f2 && isTyping(el)) return
      const run = latest.current[e.key]
      if (!run) return
      e.preventDefault()
      if (f2) e.stopImmediatePropagation()
      run()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('keydown', onKey)
      bars.splice(bars.indexOf(id), 1)
    }
  }, [])
  // More than six icons go on several rows of about the same length (a narrow screen has no room for one long row); the bar then grows upward.
  const count = order.length
  const perRow = Math.max(3, Math.min(PER_ROW, Math.floor((window.innerWidth - 28) / ICON_W)))
  const rows = Math.ceil(count / perRow)
  const cols = Math.ceil(count / rows)
  const width = cols * ICON_W + 12
  const left = Math.max(8, Math.min(x - 24, window.innerWidth - width - 8))
  return (
    <div
      ref={bar}
      className="quick labeled"
      role="toolbar"
      aria-label={tr('クイック操作')}
      style={{ left, top: Math.max(8, y - 76 - (rows - 1) * ICON_H - lift), gridTemplateColumns: `repeat(${cols}, minmax(${ICON_W - 2}px, auto))` }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      {order.map(({ item: it, num }) =>
        it ? (
          <button key={it.key} className={`btn${it.on ? ' on' : ''}`} aria-pressed={it.on} onClick={it.onClick} disabled={it.disabled} title={it.label} aria-label={it.label} aria-keyshortcuts={num || undefined}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={it.path} />
            </svg>
            <span>{num ? `${num}:${it.label}` : it.label}</span>
          </button>
        ) : (
          <button key="paint" className="btn" onClick={() => setPalette(!palette)} aria-expanded={palette} title={tr('色')} aria-label={tr('色')} aria-keyshortcuts={num}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="7.5" fill={shown?.fill ?? 'none'} stroke={shown?.stroke ?? 'currentColor'} />
            </svg>
            <span>{`${num}:${tr('色')}`}</span>
          </button>
        ),
      )}
      {paint && !noColor && palette && <ColorPanel ids={paint} line={line} fillOnly={fillOnly} />}
    </div>
  )
}
