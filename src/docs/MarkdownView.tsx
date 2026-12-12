import { Fragment, useMemo, type ReactNode } from 'react'
import { parseInline, parseMarkdown, safeHref, type Block, type Inline } from './markdown'

// The preview of Markdown: drawn from React elements (no HTML is ever put into the page).

const inline = (items: Inline[]): ReactNode[] =>
  items.map((p, i) => {
    switch (p.t) {
      case 'text':
        return <Fragment key={i}>{p.v}</Fragment>
      case 'code':
        return <code key={i}>{p.v}</code>
      case 'b':
        return <strong key={i}>{inline(p.c)}</strong>
      case 'i':
        return <em key={i}>{inline(p.c)}</em>
      case 's':
        return <del key={i}>{inline(p.c)}</del>
      case 'br':
        return <br key={i} />
      case 'a': {
        const href = safeHref(p.href)
        return href ? (
          <a key={i} href={href} target={href.startsWith('#') ? undefined : '_blank'} rel="noopener noreferrer">
            {inline(p.c)}
          </a>
        ) : (
          <Fragment key={i}>{inline(p.c)}</Fragment>
        )
      }
    }
  })

const text = (s: string) => inline(parseInline(s))
// Text with line breaks: each line break is shown as one (notes are written line by line).
const lines = (s: string): ReactNode[] =>
  s.split('\n').flatMap((l, i) => (i ? [<br key={`b${i}`} />, <Fragment key={`l${i}`}>{text(l)}</Fragment>] : [<Fragment key={`l${i}`}>{text(l)}</Fragment>]))

function blockEl(b: Block, key: number): ReactNode {
  switch (b.t) {
    case 'h': {
      const H = `h${b.n}` as 'h1'
      return <H key={key}>{text(b.text)}</H>
    }
    case 'p':
      return <p key={key}>{lines(b.text)}</p>
    case 'hr':
      return <hr key={key} />
    case 'code':
      return (
        <pre key={key} data-lang={b.lang || undefined}>
          <code>{b.text}</code>
        </pre>
      )
    case 'quote':
      return <blockquote key={key}>{b.blocks.map(blockEl)}</blockquote>
    case 'table':
      return (
        <div className="md-table" key={key}>
          <table>
            <thead>
              <tr>
                {b.head.map((c, i) => (
                  <th key={i} style={{ textAlign: b.align[i] }}>
                    {lines(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r, ri) => (
                <tr key={ri}>
                  {b.head.map((_, i) => (
                    <td key={i} style={{ textAlign: b.align[i] }}>
                      {lines(r[i] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case 'list': {
      const L = b.ordered ? 'ol' : 'ul'
      return (
        <L key={key}>
          {b.items.map((it, i) => (
            <li key={i} className={it.checked === undefined ? undefined : 'md-task'}>
              {it.checked !== undefined && <input type="checkbox" checked={it.checked} readOnly tabIndex={-1} aria-hidden="true" />}
              {lines(it.text)}
              {it.sub && blockEl(it.sub, 0)}
            </li>
          ))}
        </L>
      )
    }
  }
}

export function MarkdownView({ source }: { source: string }) {
  const blocks = useMemo(() => parseMarkdown(source), [source])
  return <div className="md-view">{blocks.map(blockEl)}</div>
}
