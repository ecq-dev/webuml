import { useEffect, useRef } from 'react'
import { forText } from './keys'

// A part of a box chosen on its own (a class's member, a lifeline's state, an ER column ...): the same keys everywhere.
// Up / Down choose the one before / after, Shift+Up / Down move it, Enter edits, Ctrl+Enter adds one after it, Delete removes it,
// Ctrl+C / V copy and paste, Escape lets go. Tab lets go and leaves the key to the board (on to the next box).
// The keys are taken before the board's own (Delete would otherwise remove the whole box), and never while text is written.
export interface ItemKeys {
  choose?: (step: -1 | 1) => void
  move?: (step: -1 | 1) => void
  edit?: () => void
  add?: () => void
  remove?: () => void
  copy?: () => void
  paste?: () => void
  release: () => void
}

export function useItemKeys(active: boolean, keys: ItemKeys) {
  const latest = useRef(keys)
  latest.current = keys
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => {
      if (forText(e)) return
      // A focused button keeps its own Enter (and Space).
      if (e.key === 'Enter' && (e.target as Element | null)?.closest?.('button, a')) return
      const k = latest.current
      const mod = e.ctrlKey || e.metaKey
      const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
      let run: (() => void) | undefined
      if (step && !mod && !e.altKey) run = e.shiftKey ? k.move && (() => k.move!(step)) : k.choose && (() => k.choose!(step))
      else if (e.key === 'Enter' && mod) run = k.add
      else if (e.key === 'Enter' && !e.shiftKey && !e.altKey) run = k.edit
      else if (e.key === 'Delete' || e.key === 'Backspace') run = k.remove
      else if (mod && e.key.toLowerCase() === 'c') run = k.copy
      else if (mod && e.key.toLowerCase() === 'v') run = k.paste
      else if (e.key === 'Escape') run = k.release
      else if (e.key === 'Tab') k.release()
      if (!run) return
      e.preventDefault()
      e.stopPropagation()
      run()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [active])
}

// A press anywhere but on the chosen thing and its own controls (`keep`: a CSS selector) lets go of it.
export function useReleaseOnPressAway(active: boolean, keep: string, release: () => void) {
  const latest = useRef(release)
  latest.current = release
  useEffect(() => {
    if (!active) return
    const away = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.(keep)) latest.current()
    }
    window.addEventListener('pointerdown', away, true)
    return () => window.removeEventListener('pointerdown', away, true)
  }, [active, keep])
}
