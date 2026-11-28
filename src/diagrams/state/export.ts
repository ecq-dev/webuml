import type { Project, StateDiagram, StateNode } from '../../types'
import { tr } from '../../i18n'
import { containerOf } from '../../board/containment'
import { oneLine } from '../../board/text'
import { activityLines, KIND_NAME, NODE_SIZE, transitionLabel } from './model'

const q = (s: string) => oneLine(s).replace(/"/g, "'")

// The smallest sized state that holds the node's centre: the composite state it is in.
export const parentOf = (d: StateDiagram, n: StateNode) => containerOf(d.states, n, NODE_SIZE)

// Mermaid state diagram: composite states nest, the start and end marks become `[*]` inside the state they lie in.
export function toStateMermaid(_p: Project, d: StateDiagram): string {
  const id = new Map(d.states.map((s, i) => [s.id, `s${i + 1}`]))
  const node = new Map(d.states.map((s) => [s.id, s]))
  const parent = new Map(d.states.map((s) => [s.id, parentOf(d, s)?.id]))
  const real = (s: StateNode) => s.kind === 'state' || s.kind === 'choice' || s.kind === 'fork' || s.kind === 'join'
  const label = (t: (typeof d.transitions)[number]) => {
    const text = q(transitionLabel(t))
    return text ? `: ${text}` : ''
  }
  // A transition is written in the block of the mark it starts or ends with, else at the top.
  const lines = (owner: string | undefined, pad: string) => {
    const out: string[] = []
    for (const t of d.transitions) {
      const a = node.get(t.from)
      const b = node.get(t.to)
      if (!a || !b) continue
      const home = a.kind === 'initial' ? parent.get(a.id) : b.kind === 'final' ? parent.get(b.id) : undefined
      if (home !== owner) continue
      const from = a.kind === 'initial' ? '[*]' : id.get(a.id)
      const to = b.kind === 'final' ? '[*]' : id.get(b.id)
      out.push(`${pad}${from} --> ${to}${label(t)}`)
    }
    return out
  }
  const out = ['stateDiagram-v2']
  const put = (s: StateNode, pad: string) => {
    const a = id.get(s.id)
    if (s.kind === 'choice' || s.kind === 'fork' || s.kind === 'join') return out.push(`${pad}state ${a} <<${s.kind}>>`)
    const kids = d.states.filter((c) => parent.get(c.id) === s.id)
    out.push(`${pad}state "${q(s.name) || ' '}" as ${a}${s.w > 0 && kids.length ? ' {' : ''}`)
    if (s.w > 0 && kids.length) {
      kids.filter(real).forEach((c) => put(c, pad + '  '))
      out.push(...lines(s.id, pad + '  '))
      out.push(`${pad}}`)
    }
    for (const l of activityLines(s.activities)) out.push(`${pad}${a} : ${q(l)}`)
  }
  d.states.filter((s) => real(s) && !parent.get(s.id)).forEach((s) => put(s, '  '))
  out.push(...lines(undefined, '  '))
  return out.join('\n')
}

// Every state with what it does inside and where it goes next.
export function toStateMarkdown(_p: Project, d: StateDiagram): string {
  const name = (id: string) => {
    const s = d.states.find((x) => x.id === id)
    return s ? q(s.name) || KIND_NAME(s.kind) : ''
  }
  const out = [tr('# 状態遷移: {name}', { name: d.name }), '', tr('| 状態 | 内部アクション | 遷移 |'), '| --- | --- | --- |']
  for (const s of d.states) {
    const next = d.transitions.filter((t) => t.from === s.id).map((t) => `${q(transitionLabel(t)) ? `${q(transitionLabel(t))} → ` : '→ '}${name(t.to)}`)
    out.push(`| ${name(s.id)} | ${activityLines(s.activities).map(q).join('<br>')} | ${next.join('<br>')} |`)
  }
  return out.join('\n')
}
