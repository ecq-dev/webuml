import { createContext, useContext, useMemo, useRef, type ReactNode } from 'react'
import type { Diagram } from '../types'
import { DIAGRAM_DOC } from './normalize'

// Detailed design of objects, for every kind of diagram: the provider holds the diagram's docs and hands out `open`
// (an object's icon bar reports it as chosen; the pane and its header icon are in App). Objects that have one wear a mark.
// `task` registers a task from the object (or edits the one that is there); `taskCounts` says how many tasks each object of the diagram has.
type Ctx = {
  docs: Record<string, string>
  select: (id: string) => void
  show: (id: string) => void
  toggle: (id: string) => void
  removeDiagram: () => void
  task: (id: string) => void
  taskCounts: Record<string, number>
}
const Doc = createContext<Ctx>({ docs: {}, select: () => {}, show: () => {}, toggle: () => {}, removeDiagram: () => {}, task: () => {}, taskCounts: {} })
export const useDocs = () => useContext(Doc)

const attr = (id: string) => id.replace(/["\\]/g, '')

// `select` tells which object is chosen (the pane follows it); `show` also opens the pane for it; `toggle` opens it, or closes it when it is open for that object already.
// `removeDiagram` deletes the diagram itself (the bar of a hold on the empty pane).
export function DocProvider({
  diagram,
  select,
  show,
  toggle,
  removeDiagram,
  task,
  taskCounts,
  children,
}: {
  diagram: Diagram
  select: (id: string) => void
  show: (id: string) => void
  toggle: (id: string) => void
  removeDiagram: () => void
  task: (id: string) => void
  taskCounts: Record<string, number>
  children: ReactNode
}) {
  const docs = diagram.docs
  // A click on the empty board (not the end of a drag) chooses the diagram itself.
  const down = useRef<{ x: number; y: number } | null>(null)
  const ctx = useMemo<Ctx>(() => ({ docs: docs ?? {}, select, show, toggle, removeDiagram, task, taskCounts }), [docs, select, show, toggle, removeDiagram, task, taskCounts])
  const marks = Object.keys(docs ?? {})
    .map(
      (id) =>
        `.react-flow__node[data-id="${attr(id)}"]::after{content:"";position:absolute;top:-7px;right:-7px;width:16px;height:16px;border-radius:50%;background:var(--accent) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='2.4' stroke-linecap='round'%3E%3Cpath d='M8 7h8M8 12h8M8 17h5'/%3E%3C/svg%3E") center/12px no-repeat;pointer-events:none}`,
    )
    .join('\n')
  return (
    <Doc.Provider value={ctx}>
      {marks && <style data-object-docs>{marks}</style>}
      <div
        className="doc-scope"
        onPointerDown={(e) => (down.current = { x: e.clientX, y: e.clientY })}
        onClick={(e) => {
          const d = down.current
          if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) return
          if ((e.target as Element).classList?.contains('react-flow__pane')) select(DIAGRAM_DOC)
        }}
      >
        {children}
      </div>
    </Doc.Provider>
  )
}
