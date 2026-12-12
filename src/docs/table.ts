// Rows copied from a spreadsheet (tab-separated, one line per row; a cell holding line breaks is wrapped in double quotes) turned into a Markdown table.
// The first row is the heading.

// The cells of each row. A quoted cell may hold tabs, line breaks and "" for a quote.
export function parseTsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const src = text.replace(/\r\n?/g, '\n')
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          cell += '"'
          i++
        } else quoted = false
      } else cell += c
    } else if (c === '"' && cell === '') quoted = true
    else if (c === '\t') {
      row.push(cell)
      cell = ''
    } else if (c === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  // Empty rows at the end (a copied range ends with a line break) are not part of the table.
  while (rows.length && rows[rows.length - 1].every((c) => c.trim() === '')) rows.pop()
  return rows
}

// A cell on one line: line breaks become <br>, and | is escaped so that it does not split the cell.
const cellText = (s: string) => s.replace(/\n/g, '<br>').replace(/\|/g, '\\|').trim()

// '' when there is nothing to make a table of.
export function tsvToMarkdown(text: string): string {
  const rows = parseTsv(text)
  if (!rows.length) return ''
  const cols = Math.max(...rows.map((r) => r.length))
  const line = (r: string[]) => `| ${Array.from({ length: cols }, (_, i) => cellText(r[i] ?? '')).join(' | ')} |`
  const [head, ...body] = rows
  return [line(head), `| ${Array.from({ length: cols }, () => '---').join(' | ')} |`, ...body.map(line)].join('\n')
}
