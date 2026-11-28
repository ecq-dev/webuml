import type { MindmapDiagram, Project, Topic } from '../../types'
import { oneLine } from '../../board/text'
import { childrenOf, rootsOf } from './model'

const q = (s: string) => oneLine(s).replace(/[()"]/g, ' ').trim() || ' '

// Mermaid mindmap: one root; with several centres they hang under the diagram's name.
export function toMindmapMermaid(_p: Project, d: MindmapDiagram): string {
  const out = ['mindmap']
  const put = (id: string, depth: number, seen: Set<string>) => {
    for (const c of childrenOf(d, id)) {
      if (seen.has(c.id)) continue
      out.push(`${'  '.repeat(depth)}${q(c.text)}`)
      put(c.id, depth + 1, new Set(seen).add(c.id))
    }
  }
  const roots = rootsOf(d)
  if (roots.length === 1) {
    out.push(`  root((${q(roots[0].text)}))`)
    put(roots[0].id, 2, new Set([roots[0].id]))
  } else {
    out.push(`  root((${q(d.name)}))`)
    for (const r of roots) {
      out.push(`    ${q(r.text)}`)
      put(r.id, 3, new Set([r.id]))
    }
  }
  return out.join('\n')
}

// A topic's line: a check for a finished one, the plan in brackets, then the memo.
const item = (t: Topic) => {
  const plan = t.start || t.end ? ` (${t.start.replace('T', ' ')} 〜 ${t.end.replace('T', ' ')})` : ''
  return `${t.done ? '[x] ' : ''}${oneLine(t.text)}${!t.done && t.progress > 0 ? ` ${t.progress}%` : ''}${plan}${t.memo.trim() ? ` — ${oneLine(t.memo)}` : ''}`
}

// A nested bullet list (an outline), one centre after another.
export function toMindmapMarkdown(_p: Project, d: MindmapDiagram): string {
  const out = [`# ${oneLine(d.name)}`, '']
  const put = (id: string, depth: number, seen: Set<string>) => {
    for (const c of childrenOf(d, id)) {
      if (seen.has(c.id)) continue
      out.push(`${'  '.repeat(depth)}- ${item(c)}`)
      put(c.id, depth + 1, new Set(seen).add(c.id))
    }
  }
  for (const r of rootsOf(d)) {
    out.push(`- ${item(r)}`)
    put(r.id, 1, new Set([r.id]))
  }
  return out.join('\n')
}
