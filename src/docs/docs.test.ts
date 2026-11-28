import { describe, expect, it } from 'vitest'
import { newProject, normalizeDiagram } from '../project'
import { toAiMarkdown } from '../diagrams/aiMarkdown'
import { newClassBox, newClassDiagram } from '../diagrams/class/model'
import { normalizeDocs, pruneDocs, withDoc } from './docs'

describe('detailed design of objects', () => {
  it('keeps only text, and clears an object whose text is emptied', () => {
    expect(normalizeDocs({ a: '# 在庫', b: '  ', c: 3 })).toEqual({ a: '# 在庫' })
    const d = newClassDiagram('c')
    const w = withDoc(d, 'x', '本文')
    expect(w.docs).toEqual({ x: '本文' })
    expect(withDoc(w, 'x', '本文')).toBe(w)
    expect('docs' in withDoc(w, 'x', ' ')).toBe(false)
  })
  it('is read from a stored diagram and dropped with its object', () => {
    const d = normalizeDiagram({ type: 'class', id: 'd', name: 'D', docs: { a: 'x', b: 'y' } })
    expect(d.docs).toEqual({ a: 'x', b: 'y' })
    expect(pruneDocs(d.docs, new Set(['a']))).toEqual({ a: 'x' })
  })
  it('goes into the Markdown for an AI under the name of its object', () => {
    const d = newClassDiagram('注文')
    const box = { ...newClassBox(1, 'class', 0, 0), id: 'k1', name: 'Order' }
    const cls = { ...d, classes: [box], docs: { k1: '## 在庫の引き当て\n期限は7日' } }
    const md = toAiMarkdown({ ...newProject('P'), diagrams: [cls] }, 'physical')
    expect(md).toContain('### 詳細設計')
    expect(md).toContain('#### Order')
    expect(md).toContain('###### 在庫の引き当て')
  })
})
