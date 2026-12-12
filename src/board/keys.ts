import { useEffect, useRef } from 'react'

// The keys every board shares, and what decides whether a key belongs to the board at all.

// A field the user types in: keys there are for the text, not for the diagram.
export const TYPING = 'input, textarea, select, [contenteditable="true"], .cm-editor'
export const isTyping = (t: EventTarget | null) => !!(t as Element | null)?.closest?.(TYPING)
// A key that belongs to the text being written (in a field, in an editor such as the Markdown pane, or while an IME is composing): a board's own keys leave it alone.
export const forText = (e: KeyboardEvent) => e.isComposing || isTyping(e.target)
// A control that has the focus (Tab and Enter are its own then).
const isControl = (t: EventTarget | null) => isTyping(t) || !!(t as Element | null)?.closest?.('button, a')
// A bubble or a dialog is open: the board leaves its keys to it.
export const inDialog = () => !!document.querySelector('.uc-bubble, .dialog, [role="dialog"]')

// The place `step` away from `i` in a list of `n`, round the ends; from nothing chosen (-1), the first (or the last going back).
export const stepIndex = (n: number, i: number, step: number) => (i < 0 ? (step > 0 ? 0 : n - 1) : (((i + step) % n) + n) % n)

// Enter opens the editor of the chosen object; Tab / Shift+Tab choose the next / previous one (return false to leave the key alone).
// Space opens the bar of a long press on the chosen object (return false to leave the key alone).
export function useBoardKeys(keys: { enter?: () => void; tab?: (step: 1 | -1) => boolean; space?: () => boolean }) {
  const latest = useRef(keys)
  latest.current = keys
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.isComposing || ev.ctrlKey || ev.metaKey || isControl(ev.target) || inDialog()) return
      if (ev.key === 'Enter' && !ev.altKey && latest.current.enter) {
        ev.preventDefault()
        latest.current.enter()
      } else if (ev.key === 'Tab' && !ev.altKey && latest.current.tab?.(ev.shiftKey ? -1 : 1)) ev.preventDefault()
      else if (ev.key === ' ' && !ev.altKey && !ev.shiftKey && latest.current.space?.()) ev.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
