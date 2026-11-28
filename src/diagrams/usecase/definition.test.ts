import { describe, expect, it } from 'vitest'
import type { Actor, UseCase } from '../../types'
import { applyUcMarkdown, ucToMarkdown } from './definition'
import { newUseCase } from './model'

const actors: Actor[] = [
  { id: 'a1', name: '顧客', kind: 'person', detail: '' },
  { id: 'a2', name: '決済サービス', kind: 'system', detail: '' },
]
const other: UseCase = { ...newUseCase([]), id: 'u2', code: 'UC-002', name: '商品を検索する' }
const uc: UseCase = {
  ...newUseCase([other]),
  id: 'u1',
  code: 'UC-001',
  name: '商品を注文する',
  summary: '顧客が商品を注文する',
  primaryActorId: 'a1',
  secondaryActorIds: ['a2'],
  basicFlow: '1. 注文する\n2. 支払う',
  relatedIds: ['u2'],
}

describe('use case definition as Markdown', () => {
  it('writes every item as a section and reads the same fields back', () => {
    const md = ucToMarkdown(uc, actors, [uc, other])
    expect(md).toContain('## 概要\n顧客が商品を注文する')
    expect(md).toContain('## 副アクター\n- 決済サービス')
    expect(md).toContain('## 事前条件\n') // an empty section is still there to be filled in
    const r = applyUcMarkdown(md, actors, [uc, other], 'u1')
    expect(r.unknown).toEqual([])
    expect(r.patch).toMatchObject({ summary: uc.summary, primaryActorId: 'a1', secondaryActorIds: ['a2'], basicFlow: uc.basicFlow, relatedIds: ['u2'], preconditions: '' })
  })
  it('lets hints stay in empty sections without becoming text', () => {
    const md = ucToMarkdown({ ...uc, basicFlow: '' }, actors, [uc, other])
    expect(md).toContain('<!--')
    expect(applyUcMarkdown(md, actors, [uc, other], 'u1').patch.basicFlow).toBe('')
  })
  it('reports names that match nothing, and keeps the primary actor out of the secondary ones', () => {
    const md = '## 主アクター\n顧客\n## 副アクター\n- 顧客\n- 配送業者\n## 関連UC\n- UC-999'
    const r = applyUcMarkdown(md, actors, [uc, other], 'u1')
    expect(r.unknown).toEqual(['配送業者', 'UC-999'])
    expect(r.patch.primaryActorId).toBe('a1')
    expect(r.patch.secondaryActorIds).toEqual([])
  })
  it('leaves the fields of sections that are not in the text as they are', () => {
    expect(Object.keys(applyUcMarkdown('## 概要\nx', actors, [uc], 'u1').patch)).toEqual(['summary'])
  })
})
