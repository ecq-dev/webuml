import { describe, expect, it } from 'vitest'
import { newProject } from '../project'
import { family } from './family'

const p = (id: string, name: string) => ({ ...newProject(name), id })

describe('local branches', () => {
  const all = [p('a', 'root'), p('b', 'b-feature'), p('c', 'c-fix'), p('d', 'd-sub'), p('x', 'other')]
  const parents = { b: 'a', c: 'a', d: 'b' }
  it('lists the root and everything cut from it, from any member', () => {
    for (const from of ['a', 'b', 'c', 'd']) expect(family(all, parents, from).map((n) => [n.p.id, n.depth])).toEqual([['a', 0], ['b', 1], ['d', 2], ['c', 1]])
  })
  it('a project with no branches is its own family', () => {
    expect(family(all, parents, 'x').map((n) => n.p.id)).toEqual(['x'])
  })
  it('a branch whose parent is gone is the root of its own family', () => {
    expect(family(all, { b: 'gone' }, 'b').map((n) => n.p.id)).toEqual(['b'])
  })
})
