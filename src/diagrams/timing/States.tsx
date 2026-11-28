import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { IconBar, type IconItem } from '../../board/IconBar'
import { useItemKeys, useReleaseOnPressAway } from '../../board/itemKeys'
import { tr } from '../../i18n'
import type { TimingDiagram, TimingLine } from '../../types'
import type { BoardProps } from '../types'
import { addState, moveState, removeState, renameState, statesOf } from './model'

// The states of a lifeline are chosen one by one on the diagram (as a class's members are): a chosen state has its own icons
// (edit, up, down, add, remove) and its own edit bubble. Up / Down choose another state, Shift+Up / Down move it, Enter edits, Delete removes.

export type StateRef = { lineId: string; i: number }
export type StateSel = { sel: (StateRef & { editing: boolean }) | null; choose: (r: StateRef, el: Element) => void }
export const StateContext = createContext<StateSel | null>(null)
export const useStateSel = () => useContext(StateContext)
export const stateKey = (r: StateRef) => `${r.lineId}:${r.i}`

const ICON = {
  edit: 'M4 20h4L19 9l-4-4L4 16z M13 7l4 4',
  up: 'M12 19V5 M6 11l6-6 6 6',
  down: 'M12 5v14 M6 13l6 6 6-6',
  add: 'M3 8h7v8h11 M17 4v6 M14 7h6',
  trash: 'M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13',
}

// x, y: the state's name (the bubble goes under it); bx, by: the top of its lifeline (the icons go above it).
type Chosen = StateRef & { editing: boolean; x: number; y: number; bx: number; by: number; stage: HTMLElement }
const place = (el: Element, stage: HTMLElement) => {
  const r = el.getBoundingClientRect()
  const n = el.closest('.react-flow__node')?.getBoundingClientRect() ?? r
  const s = stage.getBoundingClientRect()
  return { x: r.left - s.left, y: r.top - s.top, bx: r.left - s.left, by: n.top - s.top }
}

export function StateLayer({ diagram, commit, apiRef, children }: BoardProps<TimingDiagram> & { children: ReactNode }) {
  const [row, setRow] = useState<Chosen | null>(null)
  const diagramRef = useRef(diagram)
  diagramRef.current = diagram
  useEffect(() => setRow(null), [diagram.id])
  const lineOf = (id: string) => diagramRef.current.lines.find((l) => l.id === id)
  const edit = (lineId: string, fn: (l: TimingLine) => TimingLine, key?: string) =>
    commit((p) => ({ ...p, diagrams: p.diagrams.map((d) => (d.id === diagram.id && d.type === 'timing' ? { ...d, lines: d.lines.map((l) => (l.id === lineId ? fn(l) : l)) } : d)) }), key)

  // A press anywhere else lets go of the state.
  useReleaseOnPressAway(!!row, '.tm-state-hit.sel, .quick, .col-bubble', () => setRow(null))
  // The icons and the bubble follow the state when it moves.
  useLayoutEffect(() => {
    if (!row) return
    const el = row.stage.querySelector(`[data-tm-state="${CSS.escape(stateKey(row))}"]`)
    if (!el) return
    const p = place(el, row.stage)
    if (Math.abs(p.x - row.x) > 1 || Math.abs(p.y - row.y) > 1 || Math.abs(p.by - row.by) > 1) setRow({ ...row, ...p })
  })

  const count = (r: StateRef) => statesOf(lineOf(r.lineId) ?? { states: '' }).length
  const move = (r: Chosen, by: -1 | 1) => {
    if (r.i + by < 0 || r.i + by >= count(r)) return
    edit(r.lineId, (l) => moveState(l, r.i, by))
    setRow({ ...r, i: r.i + by })
  }
  const add = (r: Chosen) => {
    edit(r.lineId, (l) => addState(l, r.i))
    setRow({ ...r, i: r.i + 1, editing: true })
  }
  const remove = (r: Chosen) => {
    const n = count(r)
    if (n <= 1) return
    edit(r.lineId, (l) => removeState(l, r.i))
    setRow({ ...r, i: Math.min(r.i, n - 2), editing: false })
  }

  const ctx = useMemo<StateSel>(
    () => ({
      sel: row ? { lineId: row.lineId, i: row.i, editing: row.editing } : null,
      choose: (r, el) => {
        const stage = el.closest('.uc-stage') as HTMLElement | null
        if (!stage) return
        apiRef.current?.deselect?.()
        setRow({ ...r, editing: false, stage, ...place(el, stage) })
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [row],
  )

  // The same keys as a class's member (../../board/itemKeys); taken before the board's own (Delete would remove the whole lifeline).
  useItemKeys(!!row && !row.editing, {
    choose: (by) => row && row.i + by >= 0 && row.i + by < count(row) && setRow({ ...row, i: row.i + by }),
    move: (by) => row && move(row, by),
    edit: () => row && setRow({ ...row, editing: true }),
    add: () => row && add(row),
    remove: () => row && remove(row),
    release: () => setRow(null),
  })

  const n = row ? count(row) : 0
  const items: IconItem[] =
    row && !row.editing
      ? [
          { key: 'edit', label: tr('編集'), path: ICON.edit, onClick: () => setRow({ ...row, editing: true }) },
          { key: 'up', label: tr('上へ'), path: ICON.up, onClick: () => move(row, -1) },
          { key: 'down', label: tr('下へ'), path: ICON.down, onClick: () => move(row, 1) },
          { key: 'add', label: tr('状態を追加'), path: ICON.add, onClick: () => add(row) },
          ...(n > 1 ? [{ key: 'del', label: tr('削除'), path: ICON.trash, onClick: () => remove(row) }] : []),
        ]
      : []
  const line = row ? lineOf(row.lineId) : undefined
  const name = row && line ? statesOf(line)[row.i] : undefined
  return (
    <StateContext.Provider value={ctx}>
      {children}
      {row && !row.editing && name !== undefined && createPortal(<IconBar x={row.bx} y={row.by} items={items} onClose={() => setRow(null)} />, row.stage)}
      {row && row.editing && line && name !== undefined &&
        createPortal(
          <StateBubble
            key={stateKey(row)}
            name={name}
            title={line.name}
            at={row.i}
            total={n}
            x={row.x}
            y={row.y + 26}
            bounds={{ w: row.stage.clientWidth, h: row.stage.clientHeight }}
            onChange={(v) => edit(row.lineId, (l) => renameState(l, row.i, v), `state:${stateKey(row)}`)}
            onNavigate={(by) => row.i + by >= 0 && row.i + by < n && setRow({ ...row, i: row.i + by })}
            onAdd={() => add(row)}
            onClose={() => setRow({ ...row, editing: false })}
          />,
          row.stage,
        )}
    </StateContext.Provider>
  )
}

// The edit bubble of one state: its name (a renamed state keeps the moments it is entered). Enter closes it, Ctrl+Enter adds the next state.
function StateBubble({ name, title, at, total, x, y, bounds, onChange, onNavigate, onAdd, onClose }: { name: string; title: string; at: number; total: number; x: number; y: number; bounds: { w: number; h: number }; onChange: (v: string) => void; onNavigate: (by: -1 | 1) => void; onAdd: () => void; onClose: () => void }) {
  const [v, setV] = useState(name)
  return (
    <div
      className="col-bubble nodrag nopan"
      role="dialog"
      aria-label={tr('状態の編集')}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault()
          onAdd()
        } else if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON') {
          e.preventDefault()
          onClose()
        } else if (e.key === 'Escape') onClose()
      }}
      style={{ left: Math.max(8, Math.min(x, bounds.w - 332)), top: Math.max(8, Math.min(y, bounds.h - 160)) }}
    >
      <div className="col-bubble-head">
        <div className="col-bubble-title">
          <b>{tr('状態の編集')}</b>
          <span className="dim">
            {title} · {at + 1}/{total}
          </span>
        </div>
        <span className="sp" />
        <button className="btn icon" disabled={at <= 0} onClick={() => onNavigate(-1)} aria-label={tr('前の状態を編集')} title={tr('前の状態を編集')}>
          <svg viewBox="0 0 24 24" className="nav-ico" aria-hidden="true">
            <path d="M6 15l6-6 6 6" />
          </svg>
        </button>
        <button className="btn icon" disabled={at >= total - 1} onClick={() => onNavigate(1)} aria-label={tr('次の状態を編集')} title={tr('次の状態を編集')}>
          <svg viewBox="0 0 24 24" className="nav-ico" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        <button className="btn icon" onClick={onClose} aria-label={tr('閉じる')}>
          ×
        </button>
      </div>
      <div className="mem-row">
        <input
          type="text"
          autoFocus
          aria-label={tr('状態の名前')}
          value={v}
          onChange={(e) => {
            setV(e.target.value)
            onChange(e.target.value)
          }}
        />
      </div>
      {v.trim() !== name && <div className="dim">{tr('空の名前や、ほかの状態と同じ名前にはできません')}</div>}
    </div>
  )
}
