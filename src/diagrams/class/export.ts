import type { ClassDiagram, ClassKind, ClassRelType, Project } from '../../types'
import { tr } from '../../i18n'
import { oneLine, slug } from '../../board/text'
import type { ClassBox } from '../../types'
import { estimate } from './layout'
import { KIND_NAME, memberLines, packageOf } from './model'

const q = (s: string) => oneLine(s).replace(/"/g, '\\"')

const KEYWORD: Record<ClassKind, string> = { class: 'class', abstract: 'abstract class', interface: 'interface', enum: 'enum' }
const ARROW: Record<ClassRelType, string> = { association: '--', directed: '-->', inheritance: '--|>', realization: '..|>', dependency: '..>', aggregation: 'o--', composition: '*--' }

const named = (c: ClassBox) => `${c.name}${c.typeParams.trim() ? `<${oneLine(c.typeParams)}>` : ''}`

// A class goes in the package that holds its centre; the sizes are estimates, as the data has no measured ones.
const packageIdOf = (d: ClassDiagram, c: ClassBox) => {
  const s = estimate(c, d.show)
  return packageOf(d.packages, c, { width: s.w, height: s.h })?.id
}

export function toClassPlantUML(_p: Project, d: ClassDiagram): string {
  const used = new Set<string>()
  const alias = new Map(d.classes.map((c) => [c.id, slug(c.name || 'Class', used)]))
  const out = ['@startuml', 'hide empty members', '']
  const declare = (c: ClassBox, indent: string) => {
    const attrs = memberLines(c.attributes)
    const ops = memberLines(c.operations)
    const stereo = c.stereotype.trim() ? ` <<${oneLine(c.stereotype)}>>` : ''
    const head = `${indent}${KEYWORD[c.kind]} "${q(named(c) || alias.get(c.id)!)}" as ${alias.get(c.id)}${stereo}`
    if (!attrs.length && !ops.length) {
      out.push(head)
      return
    }
    out.push(`${head} {`, ...attrs.map((m) => `${indent}  ${m}`))
    if (attrs.length && ops.length && c.kind !== 'enum') out.push(`${indent}  --`)
    out.push(...ops.map((m) => `${indent}  ${m}`), `${indent}}`)
  }
  for (const p of d.packages) {
    const inside = d.classes.filter((c) => packageIdOf(d, c) === p.id)
    if (!inside.length) continue
    out.push(`package "${q(p.name || 'package')}" {`)
    inside.forEach((c) => declare(c, '  '))
    out.push('}')
  }
  d.classes.filter((c) => !packageIdOf(d, c)).forEach((c) => declare(c, ''))
  if (d.classes.length) out.push('')
  for (const r of d.relations) {
    const f = alias.get(r.from)
    const t = alias.get(r.to)
    if (!f || !t) continue
    // The role and the multiplicity of an end, one above the other.
    const end = (role: string, mult: string) => {
      const text = [oneLine(role), oneLine(mult)].filter(Boolean).join('\\n')
      return text ? ` "${q(text)}"` : ''
    }
    out.push(`${f}${end(r.fromRole, r.fromMult)} ${ARROW[r.type]}${end(r.toRole, r.toMult)} ${t}${r.label.trim() ? ` : ${oneLine(r.label)}` : ''}`)
    const via = r.via && alias.get(r.via)
    if (via) out.push(`(${f}, ${t}) .. ${via}`)
  }
  out.push('@enduml')
  return out.join('\n')
}

const MERMAID_ARROW: Record<ClassRelType, string> = { association: '--', directed: '-->', inheritance: '<|--', realization: '<|..', dependency: '..>', aggregation: 'o--', composition: '*--' }
const ANNOTATION: Partial<Record<ClassKind, string>> = { abstract: 'abstract', interface: 'interface', enum: 'enumeration' }

// A member for Mermaid: `{static}` is a `$` at the end, `{abstract}` a `*`.
const mermaidMember = (line: string) => {
  const stat = line.includes('{static}')
  const abs = line.includes('{abstract}')
  return `${line
    .replace(/\{(static|abstract)\}/g, '')
    .replace(/\s+/g, ' ')
    .trim()}${stat ? '$' : ''}${abs ? '*' : ''}`
}

export function toClassMermaid(_p: Project, d: ClassDiagram): string {
  const used = new Set<string>()
  const alias = new Map(d.classes.map((c) => [c.id, slug(c.name || 'Class', used)]))
  const out = ['classDiagram']
  const declare = (c: ClassBox, indent: string) => {
    const id = alias.get(c.id)!
    const gen = c.typeParams.trim() ? `~${oneLine(c.typeParams).replace(/\s+/g, '')}~` : ''
    const label = c.name && c.name !== id ? `["${q(c.name)}"]` : ''
    const attrs = memberLines(c.attributes)
    const ops = memberLines(c.operations)
    const note = [ANNOTATION[c.kind] ? `<<${ANNOTATION[c.kind]}>>` : '', c.stereotype.trim() && !ANNOTATION[c.kind] ? `<<${oneLine(c.stereotype)}>>` : ''].filter(Boolean)
    if (!attrs.length && !ops.length && !note.length) {
      out.push(`${indent}class ${id}${gen}${label}`)
      return
    }
    out.push(
      `${indent}class ${id}${gen}${label} {`,
      ...note.map((n) => `${indent}  ${n}`),
      ...attrs.map((m) => `${indent}  ${mermaidMember(m)}`),
      ...ops.map((m) => `${indent}  ${mermaidMember(m)}`),
      `${indent}}`,
    )
  }
  for (const p of d.packages) {
    const inside = d.classes.filter((c) => packageIdOf(d, c) === p.id)
    if (!inside.length) continue
    out.push(`  namespace ${slug(p.name || 'package', new Set())} {`)
    inside.forEach((c) => declare(c, '    '))
    out.push('  }')
  }
  d.classes.filter((c) => !packageIdOf(d, c)).forEach((c) => declare(c, '  '))
  for (const r of d.relations) {
    const f = alias.get(r.from)
    const t = alias.get(r.to)
    if (!f || !t) continue
    const mult = (m: string) => (m.trim() ? ` "${q(m)}"` : '')
    // Mermaid draws no role names: they go into the label.
    const roles = [r.fromRole, r.toRole].some((x) => x.trim()) ? `(${oneLine(r.fromRole)} / ${oneLine(r.toRole)})` : ''
    const text = [oneLine(r.label), roles].filter(Boolean).join(' ')
    // A parent comes first on the arrow of inheritance and realization; the others read from the whole to the part.
    const [left, right, lm, rm] = r.type === 'inheritance' || r.type === 'realization' ? [t, f, r.toMult, r.fromMult] : [f, t, r.fromMult, r.toMult]
    out.push(`  ${left}${mult(lm)} ${MERMAID_ARROW[r.type]}${mult(rm)} ${right}${text ? ` : ${text}` : ''}`)
    const via = r.via && alias.get(r.via)
    if (via) out.push(`  ${f} .. ${via}`)
  }
  return out.join('\n')
}

export function toClassMarkdown(_p: Project, d: ClassDiagram): string {
  const out = [tr('# クラス定義書: {name}', { name: d.name }), '']
  const nameOf = (id: string) => d.classes.find((c) => c.id === id)?.name ?? ''
  for (const c of d.classes) {
    out.push(`## ${named(c)}`, '')
    const pkg = d.packages.find((p) => p.id === packageIdOf(d, c))
    if (pkg) out.push(`- ${tr('パッケージ')}: ${oneLine(pkg.name)}`)
    out.push(`- ${tr('種類')}: ${KIND_NAME(c.kind)}${c.stereotype.trim() ? ` «${oneLine(c.stereotype)}»` : ''}`, '')
    const list = (title: string, text: string) => {
      const lines = memberLines(text)
      if (!lines.length) return
      out.push(`### ${title}`, '', ...lines.map((l) => `- \`${l.replace(/`/g, "'")}\``), '')
    }
    list(c.kind === 'enum' ? tr('値') : tr('属性'), c.attributes)
    list(tr('操作'), c.operations)
  }
  if (d.relations.length) {
    out.push(tr('## 関係'), '', tr('| 元 | 関係 | 先 | ラベル |'), '| --- | --- | --- | --- |')
    for (const r of d.relations) out.push(`| ${q(nameOf(r.from))} | ${REL_LABEL()[r.type]} | ${q(nameOf(r.to))} | ${q(r.label)} |`)
  }
  return out.join('\n')
}

export const REL_LABEL = (): Record<ClassRelType, string> => ({
  association: tr('関連'),
  directed: tr('関連(矢印)'),
  inheritance: tr('継承'),
  realization: tr('実現'),
  dependency: tr('依存'),
  aggregation: tr('集約'),
  composition: tr('コンポジション'),
})
