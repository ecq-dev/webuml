import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from 'react'
import { IconBar, type IconItem } from './IconBar'
import { tr } from '../i18n'
import { useDocs } from '../docs/DocContext'
import { DIAGRAM_DOC } from '../docs/normalize'

// Pressing an object and holding (about half a second, without moving) opens a bar of its own, apart from the icons that one tap shows:
// the things that cannot be taken back lightly, such as deleting the object from the project for good.

const HOLD_MS = 550
const MOVE_PX = 8
// What a press on these never starts a hold for (their own buttons, fields and handles).
const SKIP = '.panel, .quick, input, textarea, select, button, .react-flow__controls, .grip, .react-flow__handle, .react-flow__resize-control'

export type HoldTarget = { id: string; type: string }
// Where the hold happened on the stage (x, y) and what lies there: a node, a line, or the empty pane.
export type Held = { x: number; y: number; node?: HoldTarget; edge?: HoldTarget }

const typeOf = (el: Element, prefix: string) => [...el.classList].find((c) => c.startsWith(prefix))?.slice(prefix.length) ?? ''

// `point` turns a client position into one on the stage (useStage's `point`). A hold on the empty pane opens the bar of the diagram itself (see PaneHoldBar); `onPane` takes that over.
export function useHold(point: (clientX: number, clientY: number) => { x: number; y: number }, onPane?: (clientX: number, clientY: number) => void) {
  const [hold, setHold] = useState<Held | null>(null)
  const press = useRef<{ x: number; y: number; timer: number } | null>(null)
  const firedAt = useRef(0)
  const stop = () => {
    if (press.current) window.clearTimeout(press.current.timer)
    press.current = null
  }
  // Pressing anywhere but on the bar lets go of it.
  useEffect(() => {
    if (!hold) return
    const away = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest('.quick')) setHold(null)
    }
    window.addEventListener('pointerdown', away, true)
    return () => window.removeEventListener('pointerdown', away, true)
  }, [hold])
  useEffect(() => stop, [])
  return {
    hold,
    setHold,
    // The same bar for the object the keyboard has chosen (Space): over a node, on the middle of a line. False when it is not on the screen.
    openOn: (kind: 'node' | 'edge', id: string, type: string) => {
      const el = [...document.querySelectorAll(kind === 'node' ? '.react-flow__node' : '.react-flow__edge')].find((e) => e.getAttribute('data-id') === id)
      const r = el?.getBoundingClientRect()
      if (!r) return false
      const at = kind === 'node' ? point(r.left + 24, r.top + 8) : point(r.left + r.width / 2, r.top + r.height / 2)
      setHold({ ...at, [kind]: { id, type } })
      return true
    },
    handlers: {
      down: (ev: ReactPointerEvent) => {
        stop()
        const t = ev.target as HTMLElement
        // Only the first finger / the main button; the rest is a pinch or something else.
        if (!ev.isPrimary || (ev.pointerType === 'mouse' && ev.button !== 0) || t.closest(SKIP)) return
        const node = t.closest('.react-flow__node')
        const edge = t.closest('.react-flow__edge')
        const pane = t.classList.contains('react-flow__pane')
        if (!node && !edge && !pane) return
        const { clientX, clientY } = ev
        press.current = {
          x: clientX,
          y: clientY,
          timer: window.setTimeout(() => {
            press.current = null
            firedAt.current = Date.now()
            if (node) setHold({ ...point(clientX, clientY), node: { id: node.getAttribute('data-id') ?? '', type: typeOf(node, 'react-flow__node-') } })
            else if (edge) setHold({ ...point(clientX, clientY), edge: { id: edge.getAttribute('data-id') ?? '', type: typeOf(edge, 'react-flow__edge-') } })
            else if (onPane) onPane(clientX, clientY)
            else setHold(point(clientX, clientY))
          }, HOLD_MS),
        }
      },
      move: (ev: ReactPointerEvent) => {
        const p = press.current
        if (p && Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > MOVE_PX) stop()
      },
      up: stop,
      cancel: stop,
      // Letting go after a hold is not a click on the object (it would choose it and open its own icons).
      click: (ev: ReactMouseEvent) => {
        if (Date.now() - firedAt.current < 800) {
          ev.stopPropagation()
          ev.preventDefault()
          firedAt.current = 0
        }
      },
    },
  }
}

// The bar of a hold on the empty pane: the Markdown of the diagram itself, and deleting the diagram (asked once more).
export function PaneHoldBar({ hold, onClose }: { hold: Held; onClose: () => void }) {
  const { removeDiagram } = useDocs()
  return <HoldBar hold={hold} label={tr('この図を削除')} onDelete={removeDiagram} onClose={onClose} docId={DIAGRAM_DOC} />
}

const TRASH = 'M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13'
const BACK = 'M15 5l-7 7 7 7'
const MEMO = 'M4 4h16v12H10l-5 4v-4H4z'
const DOC = 'M5 4h14v16H5z M8 9h8 M8 13h8 M8 17h5'
const TASK = 'M5 4h14v16H5z M8 9l1.5 1.5L12 8 M14 9h2.5 M8 14l1.5 1.5L12 13 M14 14h2.5'
export const HOLD_ICONS = { copy: 'M9 9h11v11H9z M5 15V4h11', duplicate: 'M9 9h11v11H9z M5 15V4h11', paste: 'M9 4h6v3H9z M7 5.5H5v15h14v-15h-2 M9 13h6 M12 10v6' }

// The bar a hold opens: colour, and one icon for deleting (`label` says what it takes away), asked once more so that a slip of the finger takes nothing.
// `paint` (the ids of what is chosen) adds the colour icon; `line` is for lines, which have no background.
// `memo` adds a memo about the object, `docId` opens the Markdown details of it, `extra` is what the board adds (duplicate, copy, paste ...).
export function HoldBar({
  hold,
  label,
  onDelete,
  onClose,
  extra,
  paint,
  line,
  memo,
  docId,
}: {
  hold: Held
  label: string
  onDelete: () => void
  onClose: () => void
  extra?: IconItem[]
  paint?: string[]
  line?: boolean
  memo?: () => void
  docId?: string
}) {
  const [ask, setAsk] = useState(false)
  const { toggle, task, taskCounts } = useDocs()
  // What is done closes the bar.
  const done = (it: IconItem): IconItem => ({ ...it, onClick: () => (it.onClick(), onClose()) })
  const items: IconItem[] = ask
    ? [
        { key: 'no', label: tr('やめる'), path: BACK, onClick: () => setAsk(false) },
        {
          key: 'del',
          label: tr('削除する'),
          path: TRASH,
          onClick: () => {
            onDelete()
            onClose()
          },
        },
      ]
    : [
        ...(memo ? [done({ key: 'memo', label: tr('メモ'), path: MEMO, onClick: memo })] : []),
        ...(docId ? [done({ key: 'doc', label: 'Markdown', path: DOC, onClick: () => toggle(docId) })] : []),
        ...(docId ? [done({ key: 'task', label: taskCounts[docId] ? tr('タスク({n}件)', { n: taskCounts[docId] }) : tr('タスク登録'), path: TASK, onClick: () => task(docId) })] : []),
        ...(extra ?? []).map(done),
        { key: 'del', label, path: TRASH, onClick: () => setAsk(true) },
      ]
  return <IconBar x={hold.x} y={hold.y} items={items} paint={ask ? undefined : paint} line={line} hold onClose={onClose} />
}
