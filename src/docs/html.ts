import { parseInline, parseMarkdown, safeHref, type Block, type Inline } from './markdown'

// The Markdown as HTML text (for the project export; the preview in the app draws it from React elements instead, see MarkdownView).
// Everything that is text is escaped, and links go only where `safeHref` lets them.
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

const inline = (items: Inline[]): string =>
  items
    .map((p) => {
      switch (p.t) {
        case 'text':
          return escapeHtml(p.v)
        case 'code':
          return `<code>${escapeHtml(p.v)}</code>`
        case 'b':
          return `<strong>${inline(p.c)}</strong>`
        case 'i':
          return `<em>${inline(p.c)}</em>`
        case 's':
          return `<del>${inline(p.c)}</del>`
        case 'br':
          return '<br>'
        case 'a': {
          const href = safeHref(p.href)
          return href ? `<a href="${escapeHtml(href)}"${href.startsWith('#') ? '' : ' target="_blank" rel="noopener noreferrer"'}>${inline(p.c)}</a>` : inline(p.c)
        }
      }
    })
    .join('')

const text = (s: string) => inline(parseInline(s))
const lines = (s: string) => s.split('\n').map(text).join('<br>')

export function blockHtml(b: Block): string {
  switch (b.t) {
    case 'h':
      return `<h${Math.min(6, b.n)}>${text(b.text)}</h${Math.min(6, b.n)}>`
    case 'p':
      return `<p>${lines(b.text)}</p>`
    case 'hr':
      return '<hr>'
    case 'code':
      return `<pre${b.lang ? ` data-lang="${escapeHtml(b.lang)}"` : ''}><code>${escapeHtml(b.text)}</code></pre>`
    case 'quote':
      return `<blockquote>${b.blocks.map(blockHtml).join('')}</blockquote>`
    case 'table':
      return `<div class="md-table"><table><thead><tr>${b.head.map((c, i) => `<th${b.align[i] ? ` style="text-align:${b.align[i]}"` : ''}>${lines(c)}</th>`).join('')}</tr></thead><tbody>${b.rows
        .map((r) => `<tr>${b.head.map((_, i) => `<td${b.align[i] ? ` style="text-align:${b.align[i]}"` : ''}>${lines(r[i] ?? '')}</td>`).join('')}</tr>`)
        .join('')}</tbody></table></div>`
    case 'list': {
      const tag = b.ordered ? 'ol' : 'ul'
      return `<${tag}>${b.items
        .map((it) => `<li${it.checked === undefined ? '' : ' class="md-task"'}>${it.checked === undefined ? '' : `<input type="checkbox" disabled${it.checked ? ' checked' : ''}> `}${lines(it.text)}${it.sub ? blockHtml(it.sub) : ''}</li>`)
        .join('')}</${tag}>`
    }
  }
}

export const markdownHtml = (md: string): string => parseMarkdown(md).map(blockHtml).join('\n')
export const markdownBlocks = (md: string): Block[] => parseMarkdown(md)
