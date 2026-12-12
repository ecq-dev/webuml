import { useEffect } from 'react'
import type { Commit } from '../diagrams/types'
import { tr } from '../i18n'
import type { Project, TasklistDiagram } from '../types'
import { columnsOf } from './model'

// The panel that chooses the columns of the table of tasks: a list of the columns, each with a check box for whether it is shown.
export function ColumnsPanel({ project, diagram, commit, x, y, onClose }: { project: Project; diagram: TasklistDiagram; commit: Commit; x: number; y: number; onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])
  const hidden = new Set(diagram.hiddenColumns ?? [])
  const cols = columnsOf(project.taskFields ?? [])
  const set = (id: string, show: boolean) => {
    const next = new Set(hidden)
    if (show) next.delete(id)
    else next.add(id)
    commit((p) => ({ ...p, diagrams: p.diagrams.map((d) => (d.id === diagram.id && d.type === 'tasklist' ? { ...d, hiddenColumns: next.size ? [...next] : undefined } : d)) }), 'tl-columns')
  }
  const width = Math.min(260, window.innerWidth - 16)
  const left = Math.max(8, Math.min(x - 24, window.innerWidth - width - 8))
  return (
    <>
      <div className="menu-scrim" onPointerDown={onClose} />
      <div className="task-bubble task-columns" role="dialog" aria-label={tr('表示する列')} style={{ left, top: y + 10, width }}>
        <b>{tr('表示する列')}</b>
        <ul>
          {cols.map((c) => (
            <li key={c.id}>
              <label>
                <input type="checkbox" checked={c.fixed || !hidden.has(c.id)} disabled={c.fixed} onChange={(e) => set(c.id, e.target.checked)} />
                {c.label}
              </label>
            </li>
          ))}
        </ul>
        {hidden.size > 0 && (
          <button
            className="btn"
            onClick={() => commit((p) => ({ ...p, diagrams: p.diagrams.map((d) => (d.id === diagram.id && d.type === 'tasklist' ? { ...d, hiddenColumns: undefined } : d)) }), 'tl-columns')}
          >
            {tr('すべて表示')}
          </button>
        )}
      </div>
    </>
  )
}
