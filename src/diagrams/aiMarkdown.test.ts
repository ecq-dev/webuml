import { describe, expect, it } from 'vitest'
import { newProject } from '../project'
import { demote, toAiMarkdown } from './aiMarkdown'
import { newClassDiagram } from './class/model'
import { newSequenceDiagram } from './sequence/model'

describe('Markdown for an AI', () => {
  it('lists each diagram with its code and its memos', () => {
    const cls = {
      ...newClassDiagram('注文'),
      notes: [
        { id: 'n', x: 0, y: 0, text: '在庫は引き当てる\n期限は7日', targets: [] },
        { id: 'l', x: 0, y: 0, text: '', targets: [], link: 'x' },
      ],
    }
    const p = { ...newProject('通販'), diagrams: [cls, newSequenceDiagram('注文の流れ')] }
    const md = toAiMarkdown(p, 'physical')
    expect(md).toContain('# 通販')
    expect(md).toContain('## 注文')
    expect(md).toContain('```mermaid')
    expect(md).toContain('## 注文の流れ')
    expect(md).toContain('- 在庫は引き当てる\n  期限は7日')
    expect(md).not.toContain('"link"')
  })
  it('moves the headings of a list under the diagram, and leaves code alone', () => {
    expect(demote('# A\n```\n# not a heading\n```\n## B', 3)).toBe('#### A\n```\n# not a heading\n```\n##### B')
  })
})
