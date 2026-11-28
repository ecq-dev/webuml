import { endKinds, isIdentifying, names, typeLabel } from './model'
import type { DisplayMode, ErDiagram, Project } from '../../types'
import { oneLine, slug } from '../../board/text'

const q = (s: string) => oneLine(s).replace(/"/g, "'")
const label = (logical: string, physical: string, mode: DisplayMode) => {
  const n = names(logical, physical, mode)
  return n.sub ? `${n.main} (${n.sub})` : n.main
}
const END = { one: ['||', '||'], 'zero-one': ['|o', 'o|'], 'one-many': ['}|', '|{'], many: ['}o', 'o{'] } as const

// ER diagram as Mermaid code (the tables placed on the diagram and the lines between them).
export function toErMermaid(p: Project, d: ErDiagram, mode: DisplayMode): string {
  const used = new Set<string>()
  const alias = new Map<string, string>()
  const placed = d.placements.flatMap((pl) => p.entities.find((e) => e.id === pl.entityId) ?? [])
  placed.forEach((e) => alias.set(e.id, slug(e.physicalName || e.logicalName, used)))
  const out = ['erDiagram']
  for (const e of placed) {
    out.push(`  ${alias.get(e.id)}["${q(label(e.logicalName, e.physicalName, mode))}${e.kind === 'view' ? ' (view)' : ''}"] {`)
    const cols = new Set<string>()
    for (const c of e.columns) {
      const keys = [c.pk && 'PK', c.fk && 'FK', c.unique && 'UK'].filter(Boolean)
      let t = typeLabel({ type: (c.type || 'TYPE').trim().replace(/[^A-Za-z0-9_\-()[\]]+/g, '_'), length: c.length.replace(/[, ]+/g, '_') })
      if (!/^[A-Za-z]/.test(t)) t = `T_${t}`
      const notes = [c.logicalName && mode !== 'physical' && c.logicalName !== c.physicalName ? c.logicalName : '', c.comment].filter(Boolean)
      out.push(`    ${t} ${slug(c.physicalName || c.logicalName, cols)}${keys.length ? ` ${keys.join(', ')}` : ''}${notes.length ? ` "${q(notes.join(' / '))}"` : ''}`)
    }
    out.push('  }')
  }
  for (const r of d.relations) {
    const f = alias.get(r.from)
    const t = alias.get(r.to)
    if (!f || !t) continue
    const k = endKinds(r)
    const fk = r.fkId ? placed.flatMap((e) => (e.foreignKeys ?? []).filter((x) => x.id === r.fkId).map((x) => ({ e, x })))[0] : undefined
    out.push(`  ${f} ${END[k.from][0]}${fk && !isIdentifying(fk.e, fk.x) ? '..' : '--'}${END[k.to][1]} ${t} : "${q(r.label)}"`)
  }
  return out.join('\n')
}
