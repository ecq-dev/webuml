import type { Project, UcDiagram } from '../../types'
import { tr } from '../../i18n'
import { oneLine, slug } from '../../board/text'
import { placementId } from './model'
const q = (s: string) => oneLine(s).replace(/"/g, '\\"')

export function toUseCasePlantUML(p: Project, d: UcDiagram): string {
  const used = new Set<string>()
  const alias = new Map<string, string>()
  const actors = d.ucPlacements.flatMap((pl) => (pl.kind === 'actor' ? p.actors.filter((a) => a.id === pl.refId).map((a) => ({ a, pl })) : []))
  const cases = d.ucPlacements.flatMap((pl) => (pl.kind === 'usecase' ? p.useCases.filter((u) => u.id === pl.refId).map((u) => ({ u, pl })) : []))
  actors.forEach(({ pl }, i) => alias.set(placementId(pl), slug(`A${i + 1}`, used)))
  cases.forEach(({ u }, i) => alias.set(u.id, slug(`UC${i + 1}`, used)))

  const out = ['@startuml', 'left to right direction', '']
  for (const { a, pl } of actors) out.push(`actor "${q(a.name)}" as ${alias.get(placementId(pl))}${a.kind === 'system' ? ' <<system>>' : ''}`)
  if (actors.length) out.push('')
  // A use case belongs to a boundary when its (approximate) centre lies inside the frame.
  const inside = (b: UcDiagram['boundaries'][number], pl: { x: number; y: number }) => pl.x + 85 >= b.x && pl.x + 85 <= b.x + b.w && pl.y + 30 >= b.y && pl.y + 30 <= b.y + b.h
  const taken = new Set<string>()
  const line = (u: (typeof cases)[number]['u']) => `usecase "${q(u.code ? `${u.code}: ${u.name}` : u.name)}" as ${alias.get(u.id)}`
  for (const b of d.boundaries) {
    out.push(`rectangle "${q(b.name)}" {`)
    for (const { u, pl } of cases) {
      if (taken.has(u.id) || !inside(b, pl)) continue
      taken.add(u.id)
      out.push(`  ${line(u)}`)
    }
    out.push('}')
  }
  for (const { u } of cases) if (!taken.has(u.id)) out.push(line(u))
  out.push('')
  const arrow = { association: '--', include: '..>', extend: '..>', generalization: '--|>' } as const
  for (const l of d.ucLinks) {
    const f = alias.get(l.from)
    const t = alias.get(l.to)
    if (!f || !t) continue
    out.push(`${f} ${arrow[l.type]} ${t}${l.type === 'include' || l.type === 'extend' ? ` : <<${l.type}>>` : ''}`)
  }
  out.push('@enduml')
  return out.join('\n')
}

export function toUseCaseMarkdown(p: Project, d: UcDiagram): string {
  const actorName = (id: string | null) => p.actors.find((a) => a.id === id)?.name ?? ''
  const block = (s: string) => (s.trim() ? s.trim() : tr('(未記入)'))
  const out = [tr('# ユースケース定義書: {name}', { name: d.name }), '']
  for (const pl of d.ucPlacements) {
    const u = p.useCases.find((x) => x.id === pl.refId)
    if (!u || pl.kind !== 'usecase') continue
    out.push(`## ${u.code} ${u.name}`, '')
    out.push(tr('| 項目 | 内容 |'), '| --- | --- |')
    out.push(`| UC-ID | ${u.code} |`, tr('| ユースケース名 | {n} |', { n: q(u.name) }), tr('| 主アクター | {n} |', { n: q(actorName(u.primaryActorId)) }))
    out.push(tr('| 副アクター | {n} |', { n: q(u.secondaryActorIds.map(actorName).join('、')) }))
    out.push(tr('| 関連UC | {n} |', { n: q(u.relatedIds.flatMap((id) => p.useCases.find((x) => x.id === id)?.code ?? []).join('、')) }), '')
    const sec = (title: string, body: string) => out.push(`### ${title}`, '', block(body), '')
    sec(tr('概要'), u.summary)
    sec(tr('事前条件'), u.preconditions)
    sec(tr('事後条件'), u.postconditions)
    sec(tr('基本フロー(正常系)'), u.basicFlow)
    sec(tr('代替フロー'), u.alternativeFlows)
    sec(tr('例外フロー'), u.exceptionFlows)
    if (u.remarks.trim()) sec(tr('備考'), u.remarks)
  }
  return out.join('\n')
}
