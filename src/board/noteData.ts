import type { Note } from '../types'
import { uid } from '../util'

// Memo data shared by every diagram kind (no React, so the file-format code can use it).

// Memos sit in React Flow next to the diagram's own nodes, under ids of their own.
export const noteNodeId = (id: string) => `note:${id}`
export const isNoteNode = (nodeId: string) => nodeId.startsWith('note:')
export const noteIdOf = (nodeId: string) => nodeId.slice(5)

// Reads memos as stored by any version: a single `target`, targets as `{ kind, id }` objects, or plain ids.
export function normalizeNotes(raw: unknown): Note[] {
  if (!Array.isArray(raw)) return []
  const idOf = (t: unknown) => (typeof t === 'string' ? t : t && typeof t === 'object' && typeof (t as { id?: unknown }).id === 'string' ? (t as { id: string }).id : null)
  return raw.flatMap((n): Note[] => {
    if (!n || typeof n !== 'object' || typeof n.id !== 'string') return []
    const { target, targets, ...rest } = n as Record<string, unknown>
    const list = Array.isArray(targets) ? targets : target ? [target] : []
    const { link, ...base } = rest
    return [{ x: 0, y: 0, text: '', ...base, ...(typeof link === 'string' ? { link } : {}), targets: list.flatMap((t) => idOf(t) ?? []) } as Note]
  })
}

export const newLinkNote = (x: number, y: number): Note => ({ id: uid(), x, y, text: '', targets: [], link: '' })

export const newNote = (x: number, y: number, target: string | null): Note => ({ id: uid(), x, y, text: '', targets: target ? [target] : [] })

// Drops the given ids from the memos' targets; a memo that lost all its targets goes with them. Free memos stay.
export const pruneNotes = (notes: Note[], gone: Set<string>): Note[] =>
  notes.flatMap((n) => {
    if (!n.targets.length) return [n]
    const rest = n.targets.filter((t) => !gone.has(t))
    return rest.length ? [{ ...n, targets: rest }] : []
  })

// Positions and sizes from React Flow's node changes (keyed by node id), applied to the memos they belong to.
export const moveNotes = (notes: Note[], moves: Map<string, { x: number; y: number }>, sizes: Map<string, { width: number; height: number }>): Note[] =>
  notes.map((n) => {
    const m = moves.get(noteNodeId(n.id))
    const s = sizes.get(noteNodeId(n.id))
    return m || s ? { ...n, ...(m ? { x: m.x, y: m.y } : {}), ...(s ? { w: Math.round(s.width), h: Math.round(s.height) } : {}) } : n
  })
