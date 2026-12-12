// A small Markdown reader for the preview of the detail pane: the text is read into blocks and inline pieces (never into HTML),
// so that whatever is written in it cannot run anything; the preview draws them as React elements.
// Covers what a design note uses: headings, paragraphs, lists (nested, with check boxes), tables, quotes, code, rules, links, bold / italic / code.

export type Inline = { t: 'text'; v: string } | { t: 'code'; v: string } | { t: 'b' | 'i' | 's'; c: Inline[] } | { t: 'a'; href: string; c: Inline[] } | { t: 'br' }
export type ListItem = { checked?: boolean; text: string; sub: Block | null }
export type Block =
  | { t: 'h'; n: number; text: string }
  | { t: 'p'; text: string }
  | { t: 'code'; lang: string; text: string }
  | { t: 'hr' }
  | { t: 'quote'; blocks: Block[] }
  | { t: 'table'; head: string[]; align: ('left' | 'center' | 'right' | undefined)[]; rows: string[][] }
  | { t: 'list'; ordered: boolean; items: ListItem[] }

// Links go only to the web, to a mail address or inside the page.
export const safeHref = (href: string) => (/^(https?:|mailto:|#)/i.test(href) ? href : '')

export function parseInline(s: string): Inline[] {
  const out: Inline[] = []
  let buf = ''
  const flush = () => {
    if (buf) out.push({ t: 'text', v: buf })
    buf = ''
  }
  let i = 0
  while (i < s.length) {
    const c = s[i]
    const rest = s.slice(i)
    if (c === '\\' && i + 1 < s.length && /[\\`*_{}[\]()#+\-.!|~<>]/.test(s[i + 1])) {
      buf += s[i + 1]
      i += 2
      continue
    }
    if (c === '`') {
      const j = s.indexOf('`', i + 1)
      if (j > i) {
        flush()
        out.push({ t: 'code', v: s.slice(i + 1, j) })
        i = j + 1
        continue
      }
    }
    const br = /^<br\s*\/?>/i.exec(rest)
    if (br) {
      flush()
      out.push({ t: 'br' })
      i += br[0].length
      continue
    }
    const two = s.slice(i, i + 2)
    if (two === '**' || two === '__' || two === '~~') {
      const j = s.indexOf(two, i + 2)
      if (j > i + 2) {
        flush()
        out.push({ t: two === '~~' ? 's' : 'b', c: parseInline(s.slice(i + 2, j)) })
        i = j + 2
        continue
      }
    }
    // *italic* and _italic_ (an underscore inside a word, as in snake_case, is not one).
    if ((c === '*' || c === '_') && s[i + 1] !== ' ' && s[i + 1] !== c && !(c === '_' && /\w/.test(s[i - 1] ?? ''))) {
      let j = s.indexOf(c, i + 1)
      while (j > 0 && c === '_' && /\w/.test(s[j + 1] ?? '')) j = s.indexOf(c, j + 1)
      if (j > i + 1 && s[j - 1] !== ' ') {
        flush()
        out.push({ t: 'i', c: parseInline(s.slice(i + 1, j)) })
        i = j + 1
        continue
      }
    }
    if (c === '[') {
      const m = /^\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/.exec(rest)
      if (m) {
        flush()
        out.push({ t: 'a', href: m[2], c: parseInline(m[1]) })
        i += m[0].length
        continue
      }
    }
    const url = /^https?:\/\/[^\s<>)\]]+/.exec(rest)
    if (url && !/\w/.test(s[i - 1] ?? '')) {
      flush()
      out.push({ t: 'a', href: url[0], c: [{ t: 'text', v: url[0] }] })
      i += url[0].length
      continue
    }
    buf += c
    i++
  }
  flush()
  return out
}

// The cells of a table row: the | at the ends is dropped, and \| stays inside its cell (the inline reader turns it into a |).
const cells = (line: string) => {
  const t = line.trim().replace(/^\|/, '').replace(/(^|[^\\])\|$/, '$1')
  const out: string[] = []
  let cur = ''
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '\\' && t[i + 1] === '|') {
      cur += '\\|'
      i++
    } else if (t[i] === '|') {
      out.push(cur.trim())
      cur = ''
    } else cur += t[i]
  }
  out.push(cur.trim())
  return out
}
const isSeparator = (line: string) => line.includes('-') && /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(line) && line.includes('|')
const MARK = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/

const indentOf = (s: string) => {
  const t = s.replace(/\t/g, '    ')
  return t.length - t.trimStart().length
}

// A list starting at line `i`: the lines that are indented more than the marker belong to the item (a deeper list, or more of its text).
function readList(lines: string[], i: number): [Block, number] {
  const first = MARK.exec(lines[i])!
  const base = indentOf(first[1])
  const ordered = /\d/.test(first[2])
  const items: ListItem[] = []
  while (i < lines.length) {
    const m = MARK.exec(lines[i])
    if (!m || indentOf(m[1]) !== base) break
    let text = m[3]
    let checked: boolean | undefined
    const box = /^\[( |x|X)\]\s+(.*)$/.exec(text)
    if (box) {
      checked = box[1] !== ' '
      text = box[2]
    }
    i++
    const inner: string[] = []
    while (i < lines.length && lines[i].trim() !== '' && indentOf(lines[i]) > base) inner.push(lines[i++])
    const nested = inner.findIndex((l) => MARK.test(l))
    const more = nested < 0 ? inner : inner.slice(0, nested)
    if (more.length) text += `\n${more.map((l) => l.trim()).join('\n')}`
    items.push({ checked, text, sub: nested >= 0 ? readList(inner, nested)[0] : null })
  }
  return [{ t: 'list', ordered, items }, i]
}

export function parseMarkdown(md: string): Block[] {
  const lines = md.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (line.trim() === '') {
      i++
      continue
    }
    const fence = /^\s*(```+|~~~+)\s*([\w+-]*)/.exec(line)
    if (fence) {
      const body: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith(fence[1])) body.push(lines[i++])
      i++
      blocks.push({ t: 'code', lang: fence[2], text: body.join('\n') })
      continue
    }
    const h = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line)
    if (h) {
      blocks.push({ t: 'h', n: h[1].length, text: h[2] })
      i++
      continue
    }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
      blocks.push({ t: 'hr' })
      i++
      continue
    }
    if (line.includes('|') && i + 1 < lines.length && isSeparator(lines[i + 1])) {
      const head = cells(line)
      const align = cells(lines[i + 1]).map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : c.startsWith(':') ? 'left' : undefined))
      const rows: string[][] = []
      i += 2
      while (i < lines.length && lines[i].trim() !== '' && lines[i].includes('|')) rows.push(cells(lines[i++]))
      blocks.push({ t: 'table', head, align, rows })
      continue
    }
    if (/^\s{0,3}>/.test(line)) {
      const inner: string[] = []
      while (i < lines.length && /^\s{0,3}>/.test(lines[i])) inner.push(lines[i++].replace(/^\s{0,3}>\s?/, ''))
      blocks.push({ t: 'quote', blocks: parseMarkdown(inner.join('\n')) })
      continue
    }
    if (MARK.test(line)) {
      const [list, next] = readList(lines, i)
      blocks.push(list)
      i = next
      continue
    }
    // A paragraph runs to the next empty line, or to the line where another block starts.
    const para: string[] = []
    while (i < lines.length && lines[i].trim() !== '' && !/^\s*(```|~~~)/.test(lines[i]) && !/^\s{0,3}#{1,6}\s/.test(lines[i]) && !/^\s{0,3}>/.test(lines[i]) && !(para.length && MARK.test(lines[i]))) para.push(lines[i++])
    blocks.push({ t: 'p', text: para.map((l) => l.trim()).join('\n') })
  }
  return blocks
}
