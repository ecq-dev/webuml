import type { DisplayMode, Project } from '../types'
import { tr } from '../i18n'
import { docName } from '../docs/docs'
import { DIAGRAM_DOC } from '../docs/normalize'
import { modelOf } from './models'
import type { ExportFormat } from './types'

// The whole project as one Markdown document to hand to an AI: per diagram, its code (Mermaid if the kind has it, else PlantUML, else SysML v2),
// the kind's own Markdown list, and the memos. Layout, colours and ids are left out; only what the design says is kept.

const FENCE: Record<string, string> = { '.mmd': 'mermaid', '.puml': 'plantuml', '.sysml': 'sysml' }
const CODE_ORDER = ['.mmd', '.puml', '.sysml']

// The code format to use for a kind: the first of Mermaid, PlantUML, SysML v2 that it offers.
export const codeFormatOf = (formats: ExportFormat[]): ExportFormat | undefined => CODE_ORDER.flatMap((ext) => formats.filter((f) => f.ext === ext)).at(0)

// Pushes the headings of a Markdown text down below `depth` (so that they sit inside our own headings); fenced code is left as it is.
export function demote(md: string, depth: number): string {
  let fenced = false
  return md
    .split('\n')
    .map((l) => {
      if (/^\s*(```|~~~)/.test(l)) fenced = !fenced
      return !fenced && /^#{1,6}\s/.test(l) ? `${'#'.repeat(Math.min(6, depth))}${l}` : l
    })
    .join('\n')
}

// A code block whose fence is longer than any run of backticks inside the code.
const block = (lang: string, code: string) => {
  const longest = Math.max(2, ...(code.match(/`+/g) ?? []).map((s) => s.length))
  const f = '`'.repeat(longest + 1)
  return `${f}${lang}\n${code.replace(/\n+$/, '')}\n${f}`
}

// `ids` limits it to some diagrams; `header: false` leaves out the title, the preface and the list of diagrams (for one diagram read on its own).
export function toAiMarkdown(project: Project, mode: DisplayMode, opts: { ids?: string[]; header?: boolean; docs?: boolean } = {}): string {
  const header = opts.header !== false
  const out: string[] = header ? [`# ${project.name || tr('無題')}`, ''] : []
  if (header)
    out.push(
    tr(
      'WebUML で作った設計です。図はコード(Mermaid / PlantUML / SysML v2)で、図で表せない内容は補足の一覧とメモで書いています。実装では、図にないことを自分で決めず、設計との食い違いは先に確認してください。',
    ),
    '',
  )
  const diagrams = opts.ids ? project.diagrams.filter((d) => opts.ids!.includes(d.id)) : project.diagrams
  if (header && diagrams.length > 1) {
    out.push(`## ${tr('図の一覧')}`, '')
    diagrams.forEach((d, i) => out.push(`${i + 1}. ${d.name}(${modelOf(d.type)?.label ?? d.type})`))
    out.push('')
  }
  for (const d of diagrams) {
    const model = modelOf(d.type)
    out.push(`## ${d.name}`, '', `${tr('種類')}: ${model?.label ?? d.type}`, '')
    const formats = model?.exports ?? []
    const code = codeFormatOf(formats)
    if (code) out.push(block(FENCE[code.ext], code.generate(project, d, mode)), '')
    for (const f of formats.filter((x) => x.ext === '.md')) out.push(`### ${f.label}`, '', demote(f.generate(project, d, mode).trim(), 3), '')
    const own = opts.docs === false ? undefined : d.docs?.[DIAGRAM_DOC]
    if (own?.trim()) out.push(`### ${tr('図の詳細')}`, '', demote(own.trim(), 3), '')
    const docs = opts.docs === false ? [] : Object.entries(d.docs ?? {}).filter(([id]) => id !== DIAGRAM_DOC)
    if (docs.length) {
      out.push(`### ${tr('詳細設計')}`, '')
      for (const [id, md] of docs) out.push(`#### ${docName(project, d, id) || tr('オブジェクト')}`, '', demote(md.trim(), 4), '')
    }
    const notes = (d.notes ?? []).filter((n) => n.text.trim() && n.link === undefined)
    if (notes.length) {
      out.push(`### ${tr('メモ')}`, '')
      for (const n of notes)
        out.push(
          ...n.text
            .trim()
            .split('\n')
            .map((l, i) => (i === 0 ? `- ${l}` : `  ${l}`)),
        )
      out.push('')
    }
  }
  return (
    out
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trimEnd() + '\n'
  )
}
