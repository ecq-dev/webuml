import { createContext, useContext, useMemo, type ReactNode } from 'react'

// Memo text handed to the memo nodes outside React Flow's node data. The node data reaches a node one render later,
// which resets a controlled textarea in the middle of an IME composition (Japanese input came out garbled).
const NoteTextContext = createContext<Record<string, string>>({})

export function NoteTextProvider({ notes, children }: { notes: { id: string; text: string }[]; children: ReactNode }) {
  const texts = useMemo(() => Object.fromEntries(notes.map((n) => [n.id, n.text])), [notes])
  return <NoteTextContext.Provider value={texts}>{children}</NoteTextContext.Provider>
}

export const useNoteText = (id: string, fallback: string) => useContext(NoteTextContext)[id] ?? fallback
