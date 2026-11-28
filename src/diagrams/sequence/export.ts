import type { Project, SequenceDiagram } from '../../types'
import { tr } from '../../i18n'
import { oneLine } from '../../board/text'
import { activations, byX, fragmentSpan, fragmentTitle, KIND_NAME, lifespan, MESSAGE_NAME } from './model'

const q = (s: string) => oneLine(s).replace(/[;#]/g, ' ')

// Mermaid sequence diagram: participants left to right, messages in order.
export function toSequenceMermaid(project: Project, d: SequenceDiagram): string {
  const ps = byX(d.participants)
  const id = new Map(ps.map((p, i) => [p.id, `p${i + 1}`]))
  const out = ['sequenceDiagram']
  const decl = (p: (typeof ps)[number]) => `${p.kind === 'actor' ? 'actor' : 'participant'} ${id.get(p.id)} as ${q(p.name) || ' '}`
  // A participant a message creates is declared there ("create ..."), not at the top.
  const created = new Map(ps.flatMap((p) => (lifespan(d.messages, p.id).born !== undefined ? [[lifespan(d.messages, p.id).born!, p] as const] : [])))
  for (const p of ps) if (lifespan(d.messages, p.id).born === undefined) out.push(`  ${decl(p)}`)
  out.push('  autonumber')
  const arrow = { sync: '->>', async: '-)', return: '-->>', create: '->>', destroy: '-x', found: '-)', lost: '-)' }
  // `+` on a call opens an activation bar, `-` on its return closes it; only bars that are closed are written (Mermaid wants them balanced).
  const bars = activations(d.messages).filter((b) => b.closed)
  const opens = new Set(bars.map((b) => b.start))
  const closes = new Set(bars.map((b) => b.end))
  // Fragments become blocks (alt / else / end ...). Only ones that nest properly are written: Mermaid cannot cross blocks.
  const spans = d.fragments.flatMap((f) => {
    const s = fragmentSpan(f, d.messages)
    return s ? [{ f, ...s }] : []
  })
  const nested = spans.filter((x) => spans.every((y) => y === x || x.end < y.start || y.end < x.start || (x.start >= y.start && x.end <= y.end) || (y.start >= x.start && y.end <= x.end)))
  const guard = (g: string) => (g.trim() ? ` ${q(g)}` : '')
  let depth = 0
  const pad = () => '  '.repeat(depth + 1)
  d.messages.forEach((m, i) => {
    // A new operand of a block that is already open comes before any block that opens here.
    nested.forEach((x) => {
      const k = x.cuts.indexOf(i)
      if (k >= 0) out.push(`${'  '.repeat(depth)}${x.f.op === 'par' ? 'and' : 'else'}${guard(x.f.operands[k + 1]?.guard ?? '')}`)
    })
    // Outer blocks open first.
    nested
      .filter((x) => x.start === i)
      .sort((x, y) => y.end - x.end)
      .forEach((x) => {
        // Mermaid has no reference frame: a shaded block with a note over the lifelines stands for it.
        if (x.f.op === 'ref') {
          out.push(`${pad()}rect rgb(235, 235, 235)`)
          depth++
          const xs = byX(d.participants.filter((p) => d.messages.slice(x.start, x.end + 1).some((m) => m.from === p.id || m.to === p.id)))
          if (xs.length) out.push(`${pad()}Note over ${id.get(xs[0].id)}${xs.length > 1 ? `,${id.get(xs[xs.length - 1].id)}` : ''}: ref ${q(fragmentTitle(project, x.f)) || ' '}`)
        } else {
          out.push(`${pad()}${x.f.op}${guard(x.f.operands[0]?.guard ?? '')}`)
          depth++
        }
      })
    const a = id.get(m.from)
    const b = id.get(m.to)
    if (m.kind === 'create' && created.get(i)) out.push(`${pad()}create ${decl(created.get(i)!)}`)
    if (m.kind === 'destroy' && b && lifespan(d.messages, m.to).died === i) out.push(`${pad()}destroy ${b}`)
    // Mermaid has no dot in the open: a note stands for it.
    if (a && b && (m.kind === 'found' || m.kind === 'lost')) out.push(`${pad()}Note right of ${m.kind === 'found' ? b : a}: ${m.kind === 'found' ? '●→' : '→●'} ${q(m.label) || ' '}`)
    else if (a && b) out.push(`${pad()}${a}${arrow[m.kind]}${m.kind !== 'return' && opens.has(i) ? '+' : m.kind === 'return' && closes.has(i) ? '-' : ''}${b}: ${q(m.label) || ' '}`)
    // Inner blocks close first.
    nested
      .filter((x) => x.end === i)
      .sort((x, y) => y.start - x.start)
      .forEach(() => {
        depth--
        out.push(`${pad()}end`)
      })
  })
  return out.join('\n')
}

// The messages in order, with who sends to whom.
export function toSequenceMarkdown(_p: Project, d: SequenceDiagram): string {
  const name = (id: string) => {
    const p = d.participants.find((x) => x.id === id)
    return p ? q(p.name) || KIND_NAME(p.kind) : ''
  }
  const out = [tr('# シーケンス: {name}', { name: d.name }), '', tr('| 順 | 送信元 | 宛先 | 種類 | 内容 |'), '| --- | --- | --- | --- | --- |']
  d.messages.forEach((m, i) => out.push(`| ${i + 1} | ${name(m.from)} | ${name(m.to)} | ${MESSAGE_NAME(m.kind)} | ${q(m.label)} |`))
  return out.join('\n')
}

// PlantUML sequence diagram: like the Mermaid one, with `create` / `destroy`, the dots in the open and reference frames
// (a reference stands for the messages inside it, so they are not written).
export function toSequencePlantUML(project: Project, d: SequenceDiagram): string {
  const ps = byX(d.participants)
  const id = new Map(ps.map((p, i) => [p.id, `p${i + 1}`]))
  const decl = (p: (typeof ps)[number]) => `${p.kind === 'actor' ? 'actor' : 'participant'} "${q(p.name).replace(/"/g, "'") || ' '}" as ${id.get(p.id)}`
  const out = ['@startuml', 'autonumber']
  for (const p of ps) if (lifespan(d.messages, p.id).born === undefined) out.push(decl(p))
  const arrow = { sync: '->', async: '->>', return: '-->', create: '->', destroy: '->', found: '->', lost: '->' }
  const bars = activations(d.messages).filter((b) => b.closed)
  const spans = d.fragments.flatMap((f) => {
    const s = fragmentSpan(f, d.messages)
    return s ? [{ f, ...s }] : []
  })
  const nested = spans.filter((x) => spans.every((y) => y === x || x.end < y.start || y.end < x.start || (x.start >= y.start && x.end <= y.end) || (y.start >= x.start && y.end <= x.end)))
  const guard = (g: string) => (g.trim() ? ` ${q(g)}` : '')
  let depth = 0
  let skipTo = -1
  // Blocks that were opened (one inside a reference is not written, so it is not closed either).
  const opened = new Set<(typeof nested)[number]>()
  const pad = () => '  '.repeat(depth)
  d.messages.forEach((m, i) => {
    nested.forEach((x) => {
      const k = x.cuts.indexOf(i)
      if (k >= 0 && i > skipTo) out.push(`${'  '.repeat(Math.max(0, depth - 1))}else${guard(x.f.operands[k + 1]?.guard ?? '')}`)
    })
    nested
      .filter((x) => x.start === i && i > skipTo)
      .sort((x, y) => y.end - x.end)
      .forEach((x) => {
        if (x.f.op === 'ref') {
          const xs = byX(d.participants.filter((p) => d.messages.slice(x.start, x.end + 1).some((mm) => mm.from === p.id || mm.to === p.id)))
          const over = xs.length > 1 ? [xs[0], xs[xs.length - 1]] : xs.length ? xs : ps.slice(0, 1)
          out.push(`${pad()}ref over ${over.map((p) => id.get(p.id)).join(', ')} : ${q(fragmentTitle(project, x.f)) || ' '}`)
          skipTo = Math.max(skipTo, x.end)
        } else {
          out.push(`${pad()}${x.f.op}${guard(x.f.operands[0]?.guard ?? '')}`)
          opened.add(x)
          depth++
        }
      })
    const a = id.get(m.from)
    const b = id.get(m.to)
    if (a && b && i > skipTo) {
      const label = `: ${q(m.label) || ' '}`
      if (m.kind === 'create') out.push(`${pad()}create ${decl(ps.find((p) => p.id === m.to)!)}`)
      if (m.kind === 'found') out.push(`${pad()}[-> ${b} ${label}`)
      else if (m.kind === 'lost') out.push(`${pad()}${a} ->] ${label}`)
      else out.push(`${pad()}${a} ${arrow[m.kind]} ${b} ${label}`)
      if (m.kind === 'destroy' && lifespan(d.messages, m.to).died === i) out.push(`${pad()}destroy ${b}`)
      for (const bar of bars) {
        if (bar.start === i) out.push(`${pad()}activate ${id.get(bar.participant)}`)
        if (bar.end === i) out.push(`${pad()}deactivate ${id.get(bar.participant)}`)
      }
    }
    nested
      .filter((x) => x.end === i && opened.has(x))
      .sort((x, y) => y.start - x.start)
      .forEach(() => {
        depth--
        out.push(`${pad()}end`)
      })
  })
  out.push('@enduml')
  return out.join('\n')
}
