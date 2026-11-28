import { describe, expect, it } from 'vitest'
import type { TimingLine } from '../../types'
import { addState, moveState, removeState, renameState, stateAt, statesOf } from './model'

const line = (): TimingLine => ({ id: 'l', detail: '', name: 'A', states: '待機\n処理中', changes: [{ at: 2, state: '処理中' }, { at: 5, state: '待機' }], x: 0, y: 0 })

describe('timing states, one by one', () => {
  it('a renamed state keeps the moments it was entered', () => {
    const l = renameState(line(), 1, '実行中')
    expect(statesOf(l)).toEqual(['待機', '実行中'])
    expect(stateAt(l, 3)).toBe('実行中')
  })
  it('an empty name or a name another state has is not taken', () => {
    expect(renameState(line(), 1, '  ')).toEqual(line())
    expect(renameState(line(), 1, '待機')).toEqual(line())
  })
  it('adds a state with a new name, moves and removes one', () => {
    const l = addState(line())
    expect(statesOf(l)).toHaveLength(3)
    expect(statesOf(moveState(line(), 0, 1))).toEqual(['処理中', '待機'])
    expect(moveState(line(), 0, -1)).toEqual(line())
    const r = removeState(line(), 1)
    expect(statesOf(r)).toEqual(['待機'])
    expect(r.changes.every((c) => c.state !== '処理中')).toBe(true)
  })
})
