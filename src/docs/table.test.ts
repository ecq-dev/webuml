import { describe, expect, it } from 'vitest'
import { parseTsv, tsvToMarkdown } from './table'

describe('tab-separated rows to a Markdown table', () => {
  it('makes the first row the heading', () => {
    expect(tsvToMarkdown('名前\t型\nid\tBIGINT\nname\tTEXT')).toBe('| 名前 | 型 |\n| --- | --- |\n| id | BIGINT |\n| name | TEXT |')
  })
  it('fills the short rows, so that every row has as many cells as the longest', () => {
    expect(tsvToMarkdown('a\tb\tc\n1\n1\t2\t3')).toBe('| a | b | c |\n| --- | --- | --- |\n| 1 |  |  |\n| 1 | 2 | 3 |')
  })
  it('ignores empty rows at the end and line breaks of Windows', () => {
    expect(tsvToMarkdown('a\tb\r\n1\t2\r\n\r\n')).toBe('| a | b |\n| --- | --- |\n| 1 | 2 |')
  })
  it('escapes | and keeps the line breaks of a quoted cell as <br>', () => {
    expect(tsvToMarkdown('x\ty\n"1\n2"\ta|b')).toBe('| x | y |\n| --- | --- |\n| 1<br>2 | a\\|b |')
  })
  it('reads "" in a quoted cell as a quote, and a tab in it as part of the text', () => {
    expect(parseTsv('"say ""hi"""\t"a\tb"')).toEqual([['say "hi"', 'a\tb']])
  })
  it('gives nothing for an empty text', () => {
    expect(tsvToMarkdown('')).toBe('')
    expect(tsvToMarkdown('\n\n')).toBe('')
  })
  it('makes a table of one row (a heading only)', () => {
    expect(tsvToMarkdown('a\tb')).toBe('| a | b |\n| --- | --- |')
  })
})
