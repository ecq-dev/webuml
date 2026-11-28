import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import { Handle, NodeResizeControl, Position, type Node, type NodeProps } from '@xyflow/react'
import { tr } from '../i18n'
import type { Note } from '../types'
import { noteNodeId } from './noteData'
export * from './noteData'
import { IconBar, type IconItem } from './IconBar'
import { useNoteText } from './noteText'

// Memos, shared by every diagram kind: the data helpers, the memo node, its dotted lines and its icon bubble.
// A diagram keeps them in `notes`; a memo points at node ids or line ids of its diagram (`targets`).

// ---- edits ------------------------------------------------------------------------------------------------

export type NotePatch = Partial<Pick<Note, 'text' | 'fs' | 'link'>>

// Edits of the memos of one diagram. `edit` changes the open diagram (an undo step; `key` merges typing into one).
export function useNoteActions<D extends { notes: Note[] }>(edit: (fn: (d: D) => D, key?: string) => void) {
  const map = useCallback((fn: (notes: Note[]) => Note[], key?: string) => edit((d) => ({ ...d, notes: fn(d.notes) }), key), [edit])
  return {
    add: useCallback((n: Note) => map((ns) => [...ns, n]), [map]),
    text: useCallback((id: string, text: string) => map((ns) => ns.map((n) => (n.id === id ? { ...n, text } : n)), `note:${id}`), [map]),
    patch: useCallback((id: string, patch: NotePatch) => map((ns) => ns.map((n) => (n.id === id ? { ...n, ...patch } : n))), [map]),
    remove: useCallback((id: string) => map((ns) => ns.filter((n) => n.id !== id)), [map]),
    link: useCallback((id: string, target: string) => map((ns) => ns.map((n) => (n.id === id && !n.targets.includes(target) ? { ...n, targets: [...n.targets, target] } : n))), [map]),
    unlink: useCallback((id: string, target: string) => map((ns) => ns.map((n) => (n.id === id ? { ...n, targets: n.targets.filter((t) => t !== target) } : n))), [map]),
  }
}
export type NoteActions = ReturnType<typeof useNoteActions>

// ---- diagram links ----------------------------------------------------------------------------------------

// What a link object needs from the project: the diagrams it can point to (with the kind's icon path) and how to open one.
export interface NoteNav {
  current: string
  diagrams: { id: string; name: string; icon: string }[]
  open: (id: string) => void
}
export const NoteNavContext = createContext<NoteNav>({ current: '', diagrams: [], open: () => {} })

function DiagramIcon({ path }: { path: string }) {
  return (
    <svg className="type-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={path} />
    </svg>
  )
}

// A link object: shows where it leads; one click goes there. Until a diagram is chosen (or when it is changed) the list of diagrams shows.
function LinkBody({ note, actions }: { note: Note; actions: NoteActions }) {
  const nav = useContext(NoteNavContext)
  const [choosing, setChoosing] = useState(!note.link)
  const to = nav.diagrams.find((d) => d.id === note.link)
  const choices = nav.diagrams.filter((d) => d.id !== nav.current)
  if (choosing || !to)
    return (
      <div className="note-link-pick nodrag nowheel">
        {choices.length === 0 && <small>{tr('飛び先にできる図がありません')}</small>}
        {choices.map((d) => (
          <button
            key={d.id}
            className={d.id === note.link ? 'on' : ''}
            onClick={() => {
              actions.patch(note.id, { link: d.id })
              setChoosing(false)
            }}
          >
            <DiagramIcon path={d.icon} />
            <span>{d.name}</span>
          </button>
        ))}
      </div>
    )
  return (
    <div className="note-link-go">
      <button className="nodrag" title={tr('{name} を開く', { name: to.name })} onClick={() => nav.open(to.id)}>
        <DiagramIcon path={to.icon} />
        <span>{to.name}</span>
        <i aria-hidden="true">→</i>
      </button>
      <button className="nodrag note-link-change" aria-label={tr('飛び先を変更')} title={tr('飛び先を変更')} onClick={() => setChoosing(true)}>
        ✎
      </button>
    </div>
  )
}

// ---- look -------------------------------------------------------------------------------------------------

// Text sizes a memo can take (px); the default is the usual 13.
export const NOTE_FONTS = [10, 12, 13, 14, 16, 18, 20, 24, 28]
export const DEFAULT_NOTE_FONT = 13

// ---- node -------------------------------------------------------------------------------------------------

export type NoteRFNode = Node<{ note: Note; actions: NoteActions; onResizeStart: () => void; handleClass: string }, 'note'>

// React Flow node of a memo, for a diagram's list of nodes.
export const noteNode = (n: Note, o: { selected: boolean; actions: NoteActions; onResizeStart: () => void; handleClass: string; measured?: { width: number; height: number } }): NoteRFNode => ({
  id: noteNodeId(n.id),
  type: 'note',
  position: { x: n.x, y: n.y },
  data: { note: n, actions: o.actions, onResizeStart: o.onResizeStart, handleClass: o.handleClass },
  selected: o.selected,
  measured: o.measured,
  ...(n.w ? { width: n.w } : {}),
  ...(n.h ? { height: n.h } : {}),
})

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left]

// The memo: a title bar with its delete button, the text, dots to draw dotted lines from, and (when selected) a size grip.
export function NoteNode({ data, selected }: NodeProps<NoteRFNode>) {
  const { note, actions, onResizeStart, handleClass } = data
  const text = useNoteText(note.id, note.text)
  const ta = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (note.text) return
    const t = setTimeout(() => ta.current?.focus(), 80)
    return () => clearTimeout(t)
    // eslint-disable-next-line
  }, [])
  return (
    <div className={`note${note.h ? ' sized' : ''}${note.link !== undefined ? ' linkobj' : ''}`} style={{ width: note.w ?? 200, height: note.link !== undefined ? undefined : note.h }}>
      {selected && (
        <NodeResizeControl className="note-grip" position="bottom-right" minWidth={120} minHeight={64} onResizeStart={onResizeStart}>
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path d="M11 4L4 11 M11 8L8 11" />
          </svg>
        </NodeResizeControl>
      )}
      {SIDES.map((s) => (
        <Handle key={s} type="source" position={s} id={s} className={handleClass} />
      ))}
      <div className="note-bar">
        <span>{note.link !== undefined ? tr('図間リンク') : tr('メモ')}</span>
        <button className="nodrag" onClick={() => actions.remove(note.id)} aria-label={note.link !== undefined ? tr('リンクを削除') : tr('メモを削除')}>
          ×
        </button>
      </div>
      {note.link !== undefined ? (
        <LinkBody note={note} actions={actions} />
      ) : (
        <textarea
          className="nodrag nowheel"
          rows={Math.max(2, text.split('\n').length)}
          value={text}
          placeholder={tr('メモを入力')}
          style={note.fs ? { fontSize: note.fs } : undefined}
          ref={ta}
          onChange={(ev) => actions.text(note.id, ev.target.value)}
        />
      )}
    </div>
  )
}

// The dotted line of a memo, with a wide invisible stroke to click on; `dot` marks a point on a line it points at.
export function NoteLinkPath({ start, end, dot }: { start: { x: number; y: number }; end: { x: number; y: number }; dot?: boolean }) {
  const d = `M${start.x},${start.y} L${end.x},${end.y}`
  return (
    <g className="note-link">
      <path d={d} />
      <path className="note-link-hit" d={d} />
      {dot && <circle cx={end.x} cy={end.y} r={3.5} />}
    </g>
  )
}

// ---- bubble -----------------------------------------------------------------------------------------------

// The "smaller text" / "larger text" icons of a memo's bubble. An icon is off once its limit is reached.
export function noteFontItems(size: number | undefined, onChange: (size: number) => void): IconItem[] {
  const i = Math.max(0, NOTE_FONTS.indexOf(size ?? DEFAULT_NOTE_FONT))
  return [
    { key: 'fs-', label: tr('文字を小さく'), path: 'M3 19l5-13 5 13 M4.8 14h6.4 M16 9h6', disabled: i <= 0, onClick: () => onChange(NOTE_FONTS[i - 1]) },
    { key: 'fs+', label: tr('文字を大きく'), path: 'M3 19l5-13 5 13 M4.8 14h6.4 M19 6v6 M16 9h6', disabled: i >= NOTE_FONTS.length - 1, onClick: () => onChange(NOTE_FONTS[i + 1]) },
  ]
}

// Icon bubble over a selected memo: text size and colour.
export function NoteBubble({ x, y, note, actions, onClose }: { x: number; y: number; note: Note | undefined; actions: NoteActions; onClose: () => void }) {
  if (!note) return null
  return <IconBar x={x} y={y} noClose onClose={onClose} paint={[noteNodeId(note.id)]} items={noteFontItems(note.fs, (fs) => actions.patch(note.id, { fs }))} />
}
