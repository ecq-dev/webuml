import { beforeEach, describe, expect, it, vi } from 'vitest'
import { beginBoot, endBoot } from './boot'

describe('boot guard', () => {
  beforeEach(() => {
    const m = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) })
  })
  it('a start that finished leaves no mark, so the next start is normal', () => {
    expect(beginBoot().safe).toBe(false)
    endBoot()
    expect(beginBoot().safe).toBe(false)
  })
  it('a start that did not finish makes the next one safe, once', () => {
    expect(beginBoot().safe).toBe(false)
    // (the page was killed here: no endBoot)
    expect(beginBoot().safe).toBe(true)
    // the safe start opens nothing, so the one after is normal again
    expect(beginBoot().safe).toBe(false)
  })
})
