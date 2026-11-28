import { describe, expect, it } from 'vitest'
import { numbered, type IconItem } from './IconBar'

const it_ = (key: string, extra: Partial<IconItem> = {}): IconItem => ({ key, label: key, path: '', onClick: () => {}, ...extra })
const nums = (items: IconItem[], paint: boolean) => numbered(items, paint).map((o) => `${o.num}:${o.item?.key ?? 'paint'}`)

describe('icon bar numbers', () => {
  it('gives edit 1, colour 2, duplicate 3, delete 4 and memo 5, whatever the order of the items', () => {
    expect(nums([it_('memo'), it_('del'), it_('dup'), it_('edit')], true)).toEqual(['1:edit', '2:paint', '3:dup', '4:del', '5:memo'])
  })
  it('leaves the number of a missing one unused (a relation has no duplicate)', () => {
    expect(nums([it_('edit'), it_('memo'), it_('del')], true)).toEqual(['1:edit', '2:paint', '4:del', '5:memo'])
  })
  it('numbers the others from 6, after the standard ones', () => {
    expect(nums([it_('grow1'), it_('edit'), it_('grow2'), it_('del')], false)).toEqual(['1:edit', '4:del', '6:grow1', '7:grow2'])
  })
  it('knows the ER diagram\'s own keys', () => {
    expect(nums([it_('editTable'), it_('addColumn'), it_('note'), it_('duplicate'), it_('remove')], true)).toEqual(['1:editTable', '2:paint', '3:duplicate', '4:remove', '5:note', '6:addColumn'])
  })
  it('gives no number past 0', () => {
    const many = Array.from({ length: 8 }, (_, i) => it_(`x${i}`))
    expect(numbered(many, false).map((o) => o.num)).toEqual(['6', '7', '8', '9', '0', '', '', ''])
  })
})
