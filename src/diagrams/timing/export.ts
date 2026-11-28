import { oneLine } from '../../board/text'
import { tr } from '../../i18n'
import type { Project, TimingDiagram } from '../../types'
import { statesOf, stateAt } from './model'

const q = (s: string) => oneLine(s).replace(/"/g, "'")

// PlantUML timing diagram: `robust` lifelines with their states, then what happens at each moment.
export function toTimingPlantUML(_p: Project, d: TimingDiagram): string {
  const id = new Map(d.lines.map((l, i) => [l.id, `l${i + 1}`]))
  const out = ['@startuml']
  for (const l of d.lines) {
    out.push(`robust "${q(l.name) || ' '}" as ${id.get(l.id)}`)
    const states = statesOf(l)
    if (states.length) out.push(`${id.get(l.id)} has ${states.map((s) => `"${q(s)}"`).join(',')}`)
  }
  const times = [...new Set([0, ...d.lines.flatMap((l) => l.changes.map((c) => c.at)), ...d.messages.map((m) => m.at)])].sort((a, b) => a - b)
  for (const t of times) {
    out.push(`@${t}`)
    for (const l of d.lines) {
      const change = l.changes.find((c) => c.at === t)
      if (change) out.push(`${id.get(l.id)} is "${q(change.state)}"`)
      else if (t === 0 && stateAt(l, 0)) out.push(`${id.get(l.id)} is "${q(stateAt(l, 0))}"`)
    }
    for (const m of d.messages) {
      const a = id.get(m.from)
      const b = id.get(m.to)
      if (m.at === t && a && b) out.push(`${a} -> ${b}${m.label.trim() ? ` : ${q(m.label)}` : ''}`)
    }
  }
  for (const m of d.markers ?? []) out.push(`' ${m.at}${d.unit}: ${q(m.label)}`)
  out.push('@enduml')
  return out.join('\n')
}

// Every lifeline with the states it goes through, then the messages.
export function toTimingMarkdown(_p: Project, d: TimingDiagram): string {
  const name = (id: string) => q(d.lines.find((l) => l.id === id)?.name ?? '')
  const out = [tr('# タイミング: {name}', { name: d.name }), '', tr('| ライフライン | 状態の変化 |'), '| --- | --- |']
  for (const l of d.lines) out.push(`| ${q(l.name)} | ${[{ at: 0, state: stateAt(l, 0) }, ...l.changes.filter((c) => c.at > 0)].map((c) => `${c.at}${d.unit}: ${q(c.state)}`).join('<br>')} |`)
  if (d.messages.length) {
    out.push('', tr('| 時刻 | 送信元 | 宛先 | 内容 |'), '| --- | --- | --- | --- |')
    for (const m of [...d.messages].sort((a, b) => a.at - b.at)) out.push(`| ${m.at}${d.unit} | ${name(m.from)} | ${name(m.to)} | ${q(m.label)} |`)
  }
  if (d.markers?.length) {
    out.push('', tr('| 時刻 | マーカー |'), '| --- | --- |')
    for (const m of [...d.markers].sort((a, b) => a.at - b.at)) out.push(`| ${m.at}${d.unit} | ${q(m.label)} |`)
  }
  return out.join('\n')
}
