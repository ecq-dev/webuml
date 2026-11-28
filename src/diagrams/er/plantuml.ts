import { END_PLANTUML, endKinds, isIdentifying, names, typeLabel } from './model'
import type { DisplayMode, ErDiagram, Project } from '../../types'
import { oneLine, slug } from '../../board/text'

const label = (logical: string, physical: string, mode: DisplayMode) => {
  const n = names(logical, physical, mode)
  return n.sub ? `${n.main} (${n.sub})` : n.main
}

export function toPlantUML(p: Project, d: ErDiagram, mode: DisplayMode): string {
  const used = new Set<string>()
  const alias = new Map<string, string>()
  const placed = d.placements.flatMap((pl) => p.entities.find((e) => e.id === pl.entityId) ?? [])
  placed.forEach((e) => alias.set(e.id, slug(e.physicalName || e.logicalName, used)))

  const out = ['@startuml', 'hide circle', 'skinparam linetype ortho', '']
  for (const e of placed) {
    const a = alias.get(e.id)!
    const title = oneLine(label(e.logicalName, e.physicalName, mode)).replace(/"/g, '\\"')
    out.push(`entity "${title}" as ${a}${e.kind === 'view' ? ' <<view>>' : e.kind === 'sequence' ? ' <<sequence>>' : ''} {`)
    const field = (c: (typeof e.columns)[number]) => `${c.notNull || c.pk ? '*' : ''}${oneLine(label(c.logicalName, c.physicalName, mode))} : ${oneLine(typeLabel(c))}${c.fk ? ' <<FK>>' : ''}`
    const pks = e.columns.filter((c) => c.pk)
    const rest = e.columns.filter((c) => !c.pk)
    pks.forEach((c) => out.push(`  ${field(c)}`))
    if (pks.length && rest.length) out.push('  --')
    rest.forEach((c) => out.push(`  ${field(c)}`))
    out.push('}')
    if (e.comment.trim()) {
      out.push(`note bottom of ${a}`)
      e.comment
        .trim()
        .split('\n')
        .forEach((l) => out.push(`  ${l}`))
      out.push('end note')
    }
    out.push('')
  }
  for (const r of d.relations) {
    const f = alias.get(r.from)
    const t = alias.get(r.to)
    if (!f || !t) continue
    const l = oneLine(r.label)
    const k = endKinds(r)
    // A non-identifying foreign key is drawn dotted, as on the board.
    const fk = r.fkId ? placed.flatMap((e) => (e.foreignKeys ?? []).filter((x) => x.id === r.fkId).map((x) => ({ e, x })))[0] : undefined
    const line = fk && !isIdentifying(fk.e, fk.x) ? '..' : '--'
    out.push(`${f} ${END_PLANTUML[k.from].left}${line}${END_PLANTUML[k.to].right} ${t}${l ? ` : ${l}` : ''}`)
  }
  out.push('@enduml')
  return out.join('\n')
}
