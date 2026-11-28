import { describe, expect, it } from 'vitest'
import { copyMember, dropMember, insertAfter, moveMember, reconcileIds, removeMember, setMember, type Member } from './rows'

const L: Member[] = [
  { id: 'a', text: '+id: int' },
  { id: 'b', text: '+name: String' },
  { id: 'c', text: '+age: int' },
]
const ids = (l: Member[]) => l.map((m) => m.id)

describe('one member of a class', () => {
  it('is changed, moved, dropped and removed by its id', () => {
    expect(setMember(L, 'b', '+title: String')[1]).toEqual({ id: 'b', text: '+title: String' })
    expect(ids(setMember(L, 'b', '  '))).toEqual(['a', 'c'])
    expect(ids(moveMember(L, 'c', -1))).toEqual(['a', 'c', 'b'])
    expect(moveMember(L, 'a', -1)).toBe(L)
    expect(ids(dropMember(L, 'a', 'c'))).toEqual(['b', 'c', 'a'])
    expect(ids(removeMember(L, 'a'))).toEqual(['b', 'c'])
  })
  it('gets a copy or a new one with an id of its own', () => {
    const c = copyMember(L, 'a')
    expect(c.list.map((m) => m.text)).toEqual(['+id: int', '+id: int', '+name: String', '+age: int'])
    expect(c.made.id).not.toBe('a')
    expect(insertAfter([], null, ' +x ').list).toEqual([{ id: expect.any(String), text: '+x' }])
  })
})

describe('ids when the text is edited as a whole', () => {
  it('keeps the id of a line that is still there, also when lines were inserted or moved', () => {
    const out = reconcileIds('+id\n+name\n+age', ['a', 'b', 'c'], '+id\n+x\n+name\n+age')
    expect(out[0]).toBe('a')
    expect(out[2]).toBe('b')
    expect(out[3]).toBe('c')
    expect(out[1]).not.toMatch(/^[abc]$/)
  })
  it('keeps the id of a line changed in place', () => {
    expect(reconcileIds('+id\n+name', ['a', 'b'], '+id\n+title')).toEqual(['a', 'b'])
  })
})
