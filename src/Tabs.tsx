import { useEffect, useRef, useState, type ReactNode } from 'react'
import { KINDS } from './diagrams'
import type { Diagram, DiagramType } from './types'
import { tr } from './i18n'

// Diagram kind marker, drawn from the kind's own icon path.
export function TypeIcon({ type }: { type: DiagramType }) {
  return (
    <svg className="type-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={KINDS[type].icon} />
    </svg>
  )
}

export function Tabs({
  context,
  system,
  trailing,
  afterAdd,
  diagrams,
  activeId,
  onSelect,
  onClose,
  onAdd,
  onRename,
  onReorder,
}: {
  // Controls for the open diagram (kind specific), then the system icons in `trailing`.
  context?: ReactNode
  // The system icons (project actions, plugins and the plugin store), just left of the diagram list.
  system?: ReactNode
  trailing?: ReactNode
  // Just right of the [+] that adds a diagram (the list of diagrams).
  afterAdd?: ReactNode
  diagrams: Diagram[]
  activeId: string | null
  onSelect: (id: string) => void
  onClose: (id: string) => void
  onAdd: () => void
  onRename: (id: string, name: string) => void
  onReorder: (id: string, toIndex: number) => void
}) {
  const [editing, setEditing] = useState<string | null>(null)
  const nav = useRef<HTMLElement>(null)
  // Header icons show their name right away on hover (the browser's own title tooltip is slow and absent on some setups).
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null)
  const showTip = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType !== 'mouse') return
    const b = (e.target as HTMLElement).closest('button.tab-add') as HTMLElement | null
    if (!b || b.classList.contains('wide')) return setTip(null)
    // Move `title` aside so the browser's own tooltip does not show a second time.
    if (b.title) {
      b.dataset.tip = b.title
      b.removeAttribute('title')
    }
    const text = b.getAttribute('aria-label') || b.dataset.tip || ''
    if (!text) return setTip(null)
    const r = b.getBoundingClientRect()
    setTip({ text, x: r.left + r.width / 2, y: r.bottom + 6 })
  }
  const [dragId, setDragId] = useState<string | null>(null)
  const drag = useRef<{ id: string; pointerId: number; x: number; y: number; started: boolean; timer?: ReturnType<typeof setTimeout> } | null>(null)
  const justDragged = useRef(false)
  // The tab row scrolls sideways; once a touch drag has started it must not scroll instead.
  useEffect(() => {
    const el = nav.current
    if (!el) return
    const stop = (e: TouchEvent) => drag.current?.started && e.preventDefault()
    el.addEventListener('touchmove', stop, { passive: false })
    return () => el.removeEventListener('touchmove', stop)
  }, [])
  const startDrag = (id: string) => {
    if (!drag.current) return
    drag.current.started = true
    setDragId(id)
  }
  const endDrag = () => {
    if (drag.current?.timer) clearTimeout(drag.current.timer)
    if (drag.current?.started) {
      justDragged.current = true
      setTimeout(() => (justDragged.current = false), 0)
    }
    drag.current = null
    setDragId(null)
  }
  const onTabDown = (e: React.PointerEvent, id: string) => {
    if (editing || (e.target as HTMLElement).closest('.tab-x') || e.button > 0) return
    drag.current = { id, pointerId: e.pointerId, x: e.clientX, y: e.clientY, started: false }
    // Touch needs a press-and-hold so a swipe still scrolls the row; mouse and pen start after a small move.
    if (e.pointerType === 'touch') drag.current.timer = setTimeout(() => startDrag(id), 350)
  }
  const onTabMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d || d.pointerId !== e.pointerId) return
    if (!d.started) {
      const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y)
      if (e.pointerType === 'touch') {
        if (moved > 10) endDrag()
      } else if (moved > 5) startDrag(d.id)
      if (!drag.current?.started) return
    }
    const others = [...(nav.current?.querySelectorAll<HTMLElement>('.tab') ?? [])].filter((t) => t.dataset.id !== d.id)
    const to = others.filter((t) => {
      const r = t.getBoundingClientRect()
      return r.left + r.width / 2 < e.clientX
    }).length
    if (diagrams.findIndex((x) => x.id === d.id) !== to) onReorder(d.id, to)
  }
  return (
    <>
      <nav className="tabs" aria-label={tr('図')} ref={nav} onPointerOver={showTip} onPointerLeave={() => setTip(null)} onPointerDownCapture={() => setTip(null)}>
        {diagrams.map((d) => (
          <div
            key={d.id}
            data-id={d.id}
            className={`tab${d.id === activeId ? ' on' : ''}${d.id === dragId ? ' dragging' : ''}`}
            onPointerDown={(e) => onTabDown(e, d.id)}
            onPointerMove={onTabMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            onClickCapture={(e) => {
              if (justDragged.current) {
                e.stopPropagation()
                e.preventDefault()
              }
            }}
          >
            {editing === d.id ? (
              <input
                type="text"
                autoFocus
                defaultValue={d.name}
                aria-label={tr('図の名前')}
                onFocus={(e) => e.target.select()}
                onBlur={(e) => {
                  if (e.target.value.trim()) onRename(d.id, e.target.value.trim())
                  setEditing(null)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                  if (e.key === 'Escape') setEditing(null)
                }}
              />
            ) : (
              <button className="tab-label" title={KINDS[d.type].label} onClick={() => onSelect(d.id)} onDoubleClick={() => setEditing(d.id)}>
                <TypeIcon type={d.type} />
                {d.name}
              </button>
            )}
            <button className="tab-x" onClick={() => onClose(d.id)} aria-label={tr('{name}を閉じる', { name: d.name })}>
              ×
            </button>
          </div>
        ))}
        <button className="tab-add" aria-label={tr('図を追加')} aria-haspopup="dialog" title={tr('図を追加(Ctrl+N)')} onClick={onAdd}>
          {tr('＋')}
        </button>
        {afterAdd}
        <span className="sp" />
        {context}
        {context && <span className="head-sep" aria-hidden="true" />}
        {system}
        {trailing}
      </nav>
      {tip && (
        <div
          className="head-tip"
          role="tooltip"
          style={{ top: tip.y }}
          ref={(el) => {
            if (!el) return
            // Centred under the icon, kept inside the window.
            el.style.left = `${Math.max(4, Math.min(tip.x - el.offsetWidth / 2, window.innerWidth - el.offsetWidth - 4))}px`
          }}
        >
          {tip.text}
        </div>
      )}
    </>
  )
}
