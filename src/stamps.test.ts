import { describe, expect, it } from 'vitest'
import { sortItems } from './board/pickSort'
import { newProject } from './project'
import { stamp } from './stamps'
import type { Actor } from './types'

const actor = (id: string, name: string): Actor => ({ id, detail: '', name, kind: 'person' })

describe('stamps', () => {
  it('records when an object is made and when it changes, and forgets it when it is gone', () => {
    const p0 = newProject('P')
    const p1 = stamp(p0, { ...p0, actors: [actor('a', 'Clerk')] }, 100)
    expect(p1.stamps).toEqual({ a: { c: 100, u: 100 } })
    const p2 = stamp(p1, { ...p1, actors: [actor('a', 'Manager')] }, 200)
    expect(p2.stamps).toEqual({ a: { c: 100, u: 200 } })
    expect(stamp(p2, { ...p2, name: 'Q' }, 300)).toMatchObject({ stamps: { a: { c: 100, u: 200 } } })
    expect(stamp(p2, { ...p2, actors: [] }, 400).stamps).toEqual({})
  })
  it('gives a changed object that had no stamp an update time only', () => {
    const p0 = { ...newProject('P'), actors: [actor('a', 'Clerk')] }
    expect(stamp(p0, { ...p0, actors: [actor('a', 'Boss')] }, 50).stamps).toEqual({ a: { c: 0, u: 50 } })
  })
})

describe('sorting the lists of the search panels', () => {
  const items = [
    { name: 'b', kind: 'x', created: 2, updated: 9 },
    { name: 'a', kind: 'y', created: 3 },
    { name: 'c', kind: 'x', created: 1, updated: 5 },
  ]
  const names = (key: 'name' | 'created' | 'updated' | 'kind', dir: 'asc' | 'desc') => sortItems(items, (i) => i, { key, dir }).map((i) => i.name)
  it('orders by name, made, changed and kind, both ways', () => {
    expect(names('name', 'asc')).toEqual(['a', 'b', 'c'])
    expect(names('name', 'desc')).toEqual(['c', 'b', 'a'])
    expect(names('created', 'asc')).toEqual(['c', 'b', 'a'])
    expect(names('updated', 'desc')).toEqual(['b', 'c', 'a'])
    expect(names('kind', 'asc')).toEqual(['b', 'c', 'a'])
  })
})
