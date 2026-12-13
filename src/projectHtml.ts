import { toAiMarkdown } from './diagrams/aiMarkdown'
import { modelOf } from './diagrams/models'
import { blockHtml, escapeHtml } from './docs/html'
import { parseMarkdown } from './docs/markdown'
import { tr } from './i18n'
import type { DisplayMode, Project } from './types'

// The whole project as one HTML file to read in a browser: a table of contents, then each diagram (its picture, its code, its lists, and the Markdown
// written on the diagram and on its objects). The same Markdown that is given to an AI (see diagrams/aiMarkdown.ts) is also kept in the page as text,
// so a person reads the page and an AI reads that text (`<script type="text/markdown" id="project-markdown">`).

export interface Shot {
  svg: string
  w: number
  h: number
  // The words on the picture (for the fonts the page needs).
  text?: string
}

// The ids inside one SVG (arrow heads and the like) are made apart from those of the others: all the pictures live in one page.
export function isolateIds(svg: string, prefix: string): string {
  let out = svg
  for (const id of new Set([...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))) {
    out = out.replaceAll(`id="${id}"`, `id="${prefix}${id}"`).replaceAll(`url(#${id})`, `url(#${prefix}${id})`).replaceAll(`href="#${id}"`, `href="#${prefix}${id}"`)
  }
  return out
}

const STYLE = `
:root { color-scheme: light; }
html { scroll-behavior: smooth; }
body { margin: 0; background: #fff; color: #262320; font: 15px/1.7 'IBM Plex Sans JP', system-ui, -apple-system, 'Hiragino Sans', 'Yu Gothic', sans-serif; }
main { max-width: 1100px; margin: 0 auto; padding: 24px 20px 80px; }
h1 { font-size: 26px; margin: 8px 0 16px; }
h2 { font-size: 20px; margin: 0 0 8px; padding-top: 8px; border-top: 2px solid #c7bfa9; }
h3 { font-size: 16px; margin: 20px 0 6px; } h4, h5, h6 { font-size: 14px; margin: 16px 0 4px; }
nav ol { columns: 2; padding-left: 1.4em; } nav li { break-inside: avoid; }
section { margin: 40px 0; }
.kind { color: #6b6456; margin: 0 0 8px; }
.shot { overflow: auto; border: 1px solid #c7bfa9; border-radius: 6px; padding: 8px; background: #fff; margin: 8px 0 16px; }
.shot svg { display: block; max-width: 100%; height: auto; margin: 0 auto; }
.noshot { color: #6b6456; font-style: italic; }
pre { background: #f6f3ea; border: 1px solid #ddd6c4; border-radius: 6px; padding: 10px 12px; overflow: auto; font: 12.5px/1.5 ui-monospace, Menlo, Consolas, monospace; }
code { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 0.92em; background: #f6f3ea; padding: 0 3px; border-radius: 3px; } pre code { background: none; padding: 0; }
.md-table { overflow: auto; } table { border-collapse: collapse; margin: 8px 0; } th, td { border: 1px solid #c7bfa9; padding: 4px 8px; } th { background: #f6f3ea; text-align: left; }
blockquote { margin: 8px 0; padding: 0 12px; border-left: 3px solid #c7bfa9; color: #4a4437; }
a { color: #35618c; } .md-task { list-style: none; margin-left: -1.2em; }
@media print { main { max-width: none; } section { break-inside: auto; } .shot { break-inside: avoid; } }
`

// `shots`: the picture of each diagram that could be drawn, by id (a diagram of a kind that is not drawn on the canvas has none).
export function projectHtml(project: Project, shots: Map<string, Shot>, fontCss: string, mode: DisplayMode, lang: string): string {
  const name = project.name || tr('無題')
  const toc = project.diagrams.map((d, i) => `<li><a href="#d${i}">${escapeHtml(d.name)}</a> <small>${escapeHtml(modelOf(d.type)?.label ?? d.type)}</small></li>`).join('')
  const sections = project.diagrams
    .map((d, i) => {
      const blocks = parseMarkdown(toAiMarkdown(project, mode, { ids: [d.id], header: false }))
      const shot = shots.get(d.id)
      const picture = shot
        ? `<div class="shot">${isolateIds(shot.svg, `d${i}-`).replace('<svg', `<svg role="img" aria-label="${escapeHtml(d.name)}"`)}</div>`
        : `<p class="noshot">${escapeHtml(tr('この図は画像にできません。下のコードと一覧を見てください'))}</p>`
      // The picture goes under the heading and the kind line (the first two blocks of the diagram's part).
      const head = blocks.slice(0, 2).map(blockHtml).join('\n')
      const rest = blocks.slice(2).map(blockHtml).join('\n')
      return `<section id="d${i}">\n${head}\n${picture}\n${rest}\n</section>`
    })
    .join('\n')
  const source = toAiMarkdown(project, mode).replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--')
  return `<!doctype html>
<html lang="${escapeHtml(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="WebUML">
<title>${escapeHtml(name)}</title>
<style>
${fontCss}
${STYLE}
</style>
</head>
<body>
<main>
<h1>${escapeHtml(name)}</h1>
<nav aria-label="${escapeHtml(tr('目次'))}"><h2>${escapeHtml(tr('目次'))}</h2><ol>${toc}</ol></nav>
${sections}
</main>
<script type="text/markdown" id="project-markdown">
${source}
</script>
</body>
</html>
`
}
