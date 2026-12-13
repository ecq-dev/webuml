import { describe, expect, it } from 'vitest'
import { markdownHtml } from './docs/html'
import { isolateIds, projectHtml } from './projectHtml'
import { newProject } from './project'
import { modelOf } from './diagrams/models'

describe('markdownHtml', () => {
  it('escapes the text and keeps only safe links', () => {
    const html = markdownHtml('# T<b>\n\n**x** [a](https://e.com) [b](javascript:alert(1)) `<i>`')
    expect(html).toContain('<h1>T&lt;b&gt;</h1>')
    expect(html).toContain('<strong>x</strong>')
    expect(html).toContain('href="https://e.com"')
    expect(html).not.toContain('javascript:')
    expect(html).toContain('<code>&lt;i&gt;</code>')
  })
  it('draws tables, lists and code', () => {
    const html = markdownHtml('| a | b |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n- todo\n\n```mermaid\nA-->B\n```')
    expect(html).toContain('<th>a</th>')
    expect(html).toContain('<td>2</td>')
    expect(html).toContain('class="md-task"')
    expect(html).toContain('<pre data-lang="mermaid"><code>A--&gt;B</code></pre>')
  })
})

describe('isolateIds', () => {
  it('makes the ids of each picture its own, with the references to them', () => {
    const svg = '<svg><defs><marker id="m1"/></defs><path marker-end="url(#m1)"/><use href="#m1"/></svg>'
    const out = isolateIds(svg, 'd3-')
    expect(out).toContain('id="d3-m1"')
    expect(out).toContain('url(#d3-m1)')
    expect(out).toContain('href="#d3-m1"')
  })
})

describe('projectHtml', () => {
  it('has a title, a table of contents, the pictures, and the Markdown for an AI', () => {
    const p = { ...newProject('設計<書>'), diagrams: [{ ...modelOf('er')!.create('ER1'), id: 'a', docs: { '@diagram': 'メモ本文' } }] } as any
    const html = projectHtml(p, new Map([['a', { svg: '<svg id="x"></svg>', w: 1, h: 1 }]]), '', 'both', 'ja')
    expect(html).toContain('<title>設計&lt;書&gt;</title>')
    expect(html).toContain('href="#d0"')
    // The Markdown of the diagram is on the page as text for a person, and in the Markdown for an AI.
    expect(html.match(/メモ本文/g)!.length).toBeGreaterThanOrEqual(2)
    expect(html).toContain('<section id="d0">')
    expect(html).toContain('id="d0-x"')
    expect(html).toContain('<script type="text/markdown" id="project-markdown">')
    expect(html).not.toMatch(/<\/script>[^]*<\/script>[^]*<\/script>/)
  })
})
