import { useState } from 'react'
import { ViewportPortal, useStore } from '@xyflow/react'
import { tr } from '../../i18n'
import type { TimingDiagram, TimingLine } from '../../types'
import { NAME_W, ROW, STATE_W, TICK } from './flow'
import { statesOf } from './model'

// Time markers: a vertical line across all the lifelines at a moment, with its label above. Drag it along the axis (whole steps; with Alt, tenths).
// It stands where the lifelines' time axes begin (the leftmost lifeline's).

const timeX = (at: number) => NAME_W + STATE_W + at * TICK
const TOP = 8

export function MarkerLayer({ diagram, nodes, edit }: { diagram: TimingDiagram; nodes: TimingLine[]; edit: (fn: (d: TimingDiagram) => TimingDiagram) => void }) {
  const zoom = useStore((s) => s.transform[2])
  const [open, setOpen] = useState<string | null>(null)
  const markers = diagram.markers ?? []
  if (!markers.length || !nodes.length) return null
  const ox = Math.min(...nodes.map((l) => l.x))
  const top = Math.min(...nodes.map((l) => l.y)) - 6
  const bottom = Math.max(...nodes.map((l) => l.y + TOP + Math.max(1, statesOf(l).length) * ROW)) + 6
  const patch = (id: string, change: Partial<NonNullable<TimingDiagram['markers']>[number]>) => edit((d) => ({ ...d, markers: (d.markers ?? []).map((m) => (m.id === id ? { ...m, ...change } : m)) }))
  const drag = (e: React.PointerEvent, id: string, at0: number) => {
    e.stopPropagation()
    e.preventDefault()
    const x0 = e.clientX
    const move = (ev: PointerEvent) => {
      const raw = at0 + (ev.clientX - x0) / zoom / TICK
      patch(id, { at: Math.max(0, ev.altKey ? Math.round(raw * 10) / 10 : Math.round(raw)) })
    }
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    setOpen(id)
  }
  return (
    <ViewportPortal>
      {markers.map((m) => {
        const x = ox + timeX(m.at)
        const isOpen = open === m.id
        return (
          <div key={m.id} className="tm-marker nodrag nopan" style={{ transform: `translate(${x}px, ${top}px)`, height: bottom - top }}>
            <div className={`tm-marker-line${m.dashed ? ' dashed' : ''}${isOpen ? ' sel' : ''}`} onPointerDown={(e) => drag(e, m.id, m.at)} title={tr('ドラッグして時刻を動かします(Altで小数)')} />
            <div className="tm-marker-tag" onPointerDown={(e) => drag(e, m.id, m.at)}>
              {m.label.trim() || `${m.at}${diagram.unit}`}
            </div>
            {isOpen && (
              <div className="tm-marker-edit" onPointerDown={(e) => e.stopPropagation()}>
                <input type="text" value={m.label} autoFocus placeholder={tr('例: 締切')} onChange={(e) => patch(m.id, { label: e.target.value })} />
                <input type="number" min={0} step={0.1} value={m.at} onChange={(e) => patch(m.id, { at: Math.max(0, Number(e.target.value) || 0) })} />
                <label>
                  <input type="checkbox" checked={!!m.dashed} onChange={(e) => patch(m.id, { dashed: e.target.checked || undefined })} /> {tr('点線')}
                </label>
                <button className="btn" onClick={() => setOpen(null)}>
                  {tr('閉じる')}
                </button>
                <button className="btn danger" onClick={() => edit((d) => ({ ...d, markers: (d.markers ?? []).filter((x) => x.id !== m.id) }))}>
                  {tr('削除')}
                </button>
              </div>
            )}
          </div>
        )
      })}
    </ViewportPortal>
  )
}
