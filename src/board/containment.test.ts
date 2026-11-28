import { describe, expect, it } from 'vitest'
import { containerLayer, containerOf, holdsCentre } from './containment'

const SIZE = { width: 100, height: 40 }
const box = (id: string, x: number, y: number, w = 0, h = 0) => ({ id, x, y, w, h })

describe('containment', () => {
  it('holds a box whose centre lies inside and that is smaller', () => {
    expect(holdsCentre(box('c', 0, 0, 300, 300), box('n', 100, 100), SIZE)).toBe(true)
    expect(holdsCentre(box('c', 0, 0, 300, 300), box('n', 240, 100), SIZE)).toBe(true)
    expect(holdsCentre(box('c', 0, 0, 300, 300), box('n', 400, 100), SIZE)).toBe(false)
    expect(holdsCentre(box('c', 0, 0, 90, 30), box('n', 0, 0), SIZE)).toBe(false)
  })
  it('finds the smallest container, and only among those allowed', () => {
    const all = [box('big', 0, 0, 500, 500), box('small', 50, 50, 200, 200), box('n', 100, 100)]
    expect(containerOf(all, all[2], SIZE)?.id).toBe('small')
    expect(containerOf(all, all[1], SIZE)?.id).toBe('big')
    expect(containerOf(all, all[0], SIZE)).toBeUndefined()
    expect(containerOf(all, all[2], SIZE, (c) => c.id !== 'small')?.id).toBe('big')
  })
  it('puts smaller containers above larger ones, all behind the rest', () => {
    expect(containerLayer({ w: 200, h: 200 })).toBeGreaterThan(containerLayer({ w: 800, h: 800 }))
    expect(containerLayer({ w: 200, h: 200 })).toBeLessThan(0)
  })
})
