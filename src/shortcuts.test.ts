import { describe, expect, it } from 'vitest'
import { keyText, matches, SHORTCUTS, shortcutOf } from './shortcuts'

// The parts of a key event the matching reads (the tests run without a browser).
const ev = (init: { key: string; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean; metaKey?: boolean }) =>
  ({ code: '', isComposing: false, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...init }) as KeyboardEvent

describe('shortcuts', () => {
  it('have one id each, and a way to press or show', () => {
    expect(new Set(SHORTCUTS.map((s) => s.id)).size).toBe(SHORTCUTS.length)
    for (const s of SHORTCUTS) expect(s.keys.length).toBeGreaterThan(0)
  })
  it('no two shortcuts are pressed the same way', () => {
    const seen = new Set<string>()
    for (const s of SHORTCUTS)
      for (const k of s.keys) {
        if (typeof k === 'string') continue
        const t = keyText(k).toLowerCase()
        expect(seen.has(t)).toBe(false)
        seen.add(t)
      }
  })
  it('are found from the key event, with the modifiers as given', () => {
    expect(shortcutOf(ev({ key: 'F1' }))?.id).toBe('help')
    expect(shortcutOf(ev({ key: 'F7' }))?.id).toBe('diagrams')
    expect(shortcutOf(ev({ key: 'F3' }))?.id).toBe('doc')
    expect(shortcutOf(ev({ key: 'F2' }))?.id).toBe('enter')
    expect(shortcutOf(ev({ key: 'F5' }))?.id).toBe('ai')
    expect(shortcutOf(ev({ key: 'F6' }))?.id).toBe('branches')
    expect(shortcutOf(ev({ key: ' ', ctrlKey: true }))?.id).toBe('diagrams')
    expect(shortcutOf(ev({ key: ' ', shiftKey: true }))?.id).toBe('pick')
    expect(shortcutOf(ev({ key: 'Enter', altKey: true }))?.id).toBe('add')
    expect(shortcutOf(ev({ key: 'F4' }))?.id).toBe('pick')
    expect(shortcutOf(ev({ key: 'N', ctrlKey: true }))?.id).toBe('newDiagram')
    expect(shortcutOf(ev({ key: '+', shiftKey: true }))?.id).toBe('zoomIn')
    expect(shortcutOf(ev({ key: '+' }))?.id).toBe('zoomIn')
    expect(shortcutOf(ev({ key: '-' }))?.id).toBe('zoomOut')
    expect(shortcutOf(ev({ key: '=' }))?.id).toBe('fit')
    expect(shortcutOf(ev({ key: '=', shiftKey: true }))?.id).toBe('fit')
    // Not the browser's own zoom (Ctrl/Cmd and +, -)
    expect(shortcutOf(ev({ key: '-', ctrlKey: true }))).toBeUndefined()
    expect(shortcutOf(ev({ key: '+', metaKey: true }))).toBeUndefined()
    // Not with an extra modifier, nor with Cmd.
    expect(shortcutOf(ev({ key: 'F1', shiftKey: true }))).toBeUndefined()
    expect(shortcutOf(ev({ key: 'n', ctrlKey: true, metaKey: true }))).toBeUndefined()
    expect(matches(ev({ key: 'F3' }), { key: 'F3' })).toBe(true)
  })
})
