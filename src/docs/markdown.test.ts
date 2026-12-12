import { describe, expect, it } from 'vitest'
import { parseInline, parseMarkdown, safeHref } from './markdown'

describe('Markdown blocks', () => {
  it('reads headings, paragraphs and rules', () => {
    expect(parseMarkdown('# 見出し\n\n本文1\n本文2\n\n---')).toEqual([
      { t: 'h', n: 1, text: '見出し' },
      { t: 'p', text: '本文1\n本文2' },
      { t: 'hr' },
    ])
  })
  it('reads a table made by the table panel (header, separator, rows, | escaped)', () => {
    const [t] = parseMarkdown('| 名前 | 型 |\n| --- | --- |\n| id | BIGINT |\n| a\\|b | x<br>y |')
    expect(t).toEqual({
      t: 'table',
      head: ['名前', '型'],
      align: [undefined, undefined],
      rows: [
        ['id', 'BIGINT'],
        ['a\\|b', 'x<br>y'],
      ],
    })
  })
  it('reads the alignment of a table', () => {
    const [t] = parseMarkdown('a|b|c\n:--|:-:|--:\n1|2|3')
    expect(t).toMatchObject({ t: 'table', align: ['left', 'center', 'right'] })
  })
  it('reads nested lists and check boxes', () => {
    const [l] = parseMarkdown('- a\n  - a1\n  - a2\n- [x] b\n- [ ] c')
    expect(l).toEqual({
      t: 'list',
      ordered: false,
      items: [
        { checked: undefined, text: 'a', sub: { t: 'list', ordered: false, items: [{ checked: undefined, text: 'a1', sub: null }, { checked: undefined, text: 'a2', sub: null }] } },
        { checked: true, text: 'b', sub: null },
        { checked: false, text: 'c', sub: null },
      ],
    })
  })
  it('reads an ordered list, and a list right after a paragraph line', () => {
    expect(parseMarkdown('1. 一\n2. 二')[0]).toMatchObject({ t: 'list', ordered: true })
    expect(parseMarkdown('前置き\n- a')).toMatchObject([{ t: 'p' }, { t: 'list' }])
  })
  it('keeps the inside of code as it is', () => {
    expect(parseMarkdown('```ts\n# not a heading\n- not a list\n```')).toEqual([{ t: 'code', lang: 'ts', text: '# not a heading\n- not a list' }])
  })
  it('reads a quote, which may hold other blocks', () => {
    expect(parseMarkdown('> 注意\n> - a')).toEqual([{ t: 'quote', blocks: [{ t: 'p', text: '注意' }, { t: 'list', ordered: false, items: [{ checked: undefined, text: 'a', sub: null }] }] }])
  })
})

describe('Markdown inline', () => {
  it('reads bold, italic, strike and code', () => {
    expect(parseInline('a **b** *c* ~~d~~ `e`')).toEqual([
      { t: 'text', v: 'a ' },
      { t: 'b', c: [{ t: 'text', v: 'b' }] },
      { t: 'text', v: ' ' },
      { t: 'i', c: [{ t: 'text', v: 'c' }] },
      { t: 'text', v: ' ' },
      { t: 's', c: [{ t: 'text', v: 'd' }] },
      { t: 'text', v: ' ' },
      { t: 'code', v: 'e' },
    ])
  })
  it('does not take the underscores of snake_case_name for italic', () => {
    expect(parseInline('snake_case_name')).toEqual([{ t: 'text', v: 'snake_case_name' }])
  })
  it('reads links and bare addresses, and <br>', () => {
    expect(parseInline('[docs](https://example.com) と https://a.example/x<br>y')).toEqual([
      { t: 'a', href: 'https://example.com', c: [{ t: 'text', v: 'docs' }] },
      { t: 'text', v: ' と ' },
      { t: 'a', href: 'https://a.example/x', c: [{ t: 'text', v: 'https://a.example/x' }] },
      { t: 'br' },
      { t: 'text', v: 'y' },
    ])
  })
  it('reads an escaped character as it is', () => {
    expect(parseInline('a\\|b \\*c\\*')).toEqual([{ t: 'text', v: 'a|b *c*' }])
  })
  it('writes no HTML: tags stay text, and only safe addresses are linked', () => {
    expect(parseInline('<script>x</script>')).toEqual([{ t: 'text', v: '<script>x</script>' }])
    expect(safeHref('javascript:alert(1)')).toBe('')
    expect(safeHref('https://example.com')).toBe('https://example.com')
    expect(safeHref('#top')).toBe('#top')
  })
})
