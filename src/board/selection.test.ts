import type { NodeChange } from '@xyflow/react'
import { describe, expect, it } from 'vitest'
import { applySelectChanges } from './selection'

const sel = (id: string, selected: boolean): NodeChange => ({ type: 'select', id, selected })

describe('applySelectChanges', () => {
  it('adds and removes ids', () => {
    const base = new Set(['a'])
    expect([...applySelectChanges(base, [sel('b', true)])].sort()).toEqual(['a', 'b'])
    expect([...applySelectChanges(base, [sel('a', false)])]).toEqual([])
  })
  it('replaces the selection on a plain click (others deselected, one selected)', () => {
    const r = applySelectChanges(new Set(['a', 'b']), [sel('a', false), sel('b', false), sel('c', true)])
    expect([...r]).toEqual(['c'])
  })
  it('returns the same set when nothing changes', () => {
    const base = new Set(['a'])
    expect(applySelectChanges(base, [sel('a', true), sel('z', false)])).toBe(base)
    expect(applySelectChanges(base, [{ type: 'position', id: 'a' } as NodeChange])).toBe(base)
  })
  it('ignores ids that are not accepted', () => {
    const r = applySelectChanges(new Set(), [sel('boundary', true), sel('a', true)], (id) => id !== 'boundary')
    expect([...r]).toEqual(['a'])
  })
})
