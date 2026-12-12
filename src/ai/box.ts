import { bddConfig, ibdConfig, parametricConfig, requirementConfig } from '../diagrams/sysml1/def'
import { sysmlActionConfig, sysmlInterconnectConfig, sysmlRequirementConfig, sysmlStateConfig, sysmlStructureConfig } from '../diagrams/sysml/def'
import { communicationConfig } from '../diagrams/communication/def'
import { compositeConfig } from '../diagrams/composite/def'
import { flowchartConfig } from '../diagrams/flowchart/def'
import { networkConfig } from '../diagrams/network/def'
import { objectConfig } from '../diagrams/object/def'
import { overviewConfig } from '../diagrams/overview/def'
import { packageConfig } from '../diagrams/package/def'
import { profileConfig } from '../diagrams/profile/def'
import { screenflowConfig } from '../diagrams/screenflow/def'
import { wireframeConfig } from '../diagrams/wireframe/def'
import { gitbranchConfig } from '../diagrams/gitbranch/def'
import { kindDef, newBoxLink, newBoxNode, parentOf as boxParent, type BoxConfig } from '../diagrams/box/kit'
import { newCompLink, newCompNode } from '../diagrams/component/model'
import { componentKit, tidyBox, tidyComponent } from '../diagrams/tidy'
import { newTimingLine } from '../diagrams/timing/model'
import type { BoxDiagram, BoxLink, BoxNode, CompKind, CompLink, CompLinkType, CompNode, ComponentDiagram, Project, TimingDiagram, TimingLine } from '../types'
import { uid } from '../util'
import { nestedApply, type ApplyKit } from './nested'
import type { UmlResult } from './uml'

// Writing the other diagrams from the AI: the kinds made of boxes and lines (one description each, see diagrams/box), the component diagram and the timing diagram.
type Input = Record<string, any>
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const list = <T = any>(v: unknown): T[] => (Array.isArray(v) ? v : [])
const low = (s: string) => s.trim().toLowerCase()
const bad = (project: Project, message: string): UmlResult => ({ project, output: message, isError: true })
const lines = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean).join('\n') : str(v))

export const BOX_CONFIGS: BoxConfig[] = [
  packageConfig, objectConfig, compositeConfig, profileConfig, communicationConfig, overviewConfig, flowchartConfig, screenflowConfig, gitbranchConfig, wireframeConfig, networkConfig,
  bddConfig, ibdConfig, requirementConfig, parametricConfig, sysmlRequirementConfig, sysmlStructureConfig, sysmlInterconnectConfig, sysmlActionConfig, sysmlStateConfig,
]
export const boxConfigOf = (type: string) => BOX_CONFIGS.find((c) => c.type === type)

// For the tool's description: every kind with what its boxes and lines can be.
export const boxKindsText = () => BOX_CONFIGS.map((c) => `${c.type} (${c.label}): boxes ${c.kinds.map((k) => k.key).join(' / ')}; lines ${c.links.map((l) => l.key).join(' / ')}${c.kinds.some((k) => k.holds) ? '; ' + c.kinds.filter((k) => k.holds).map((k) => k.key).join(' / ') + ' can hold other boxes' : ''}`).join('\n')

const boxKit = (c: BoxConfig): ApplyKit<BoxNode, BoxLink, BoxDiagram> => ({
  nodesKey: 'nodes',
  linksKey: 'links',
  kinds: c.kinds.map((k) => k.key),
  linkTypes: c.links.map((l) => l.key),
  linkDefault: c.links[0].key,
  canHold: (n) => !!kindDef(c, n.kind).holds,
  make: (n, kind) => newBoxNode(c, n, kind ?? c.kinds[0].key, 0, 0),
  patch: (cur, n) => ({
    ...cur,
    ...(n.stereotype !== undefined ? { stereotype: str(n.stereotype) } : {}),
    ...(n.body !== undefined ? { body: lines(n.body) } : {}),
    ...(n.note !== undefined ? { detail: str(n.note) } : {}),
  }),
  makeLine: (from, to, type, l) => ({ ...newBoxLink(c, from, to, type), fromEnd: str(l.from_end), toEnd: str(l.to_end) }),
  tidy: (d, parents) => tidyBox(c, d, parents),
  parentOf: (d, n) => boxParent(c, d, n)?.id,
})

export function boxApply(p: Project, d: BoxDiagram, input: Input): UmlResult {
  const c = boxConfigOf(d.type)
  if (!c) return bad(p, `box_apply cannot write a ${d.type} diagram`)
  const r = nestedApply(p, d, input, boxKit(c))
  if (r.isError) return r
  // `layout`: the screen layout diagram a screen of a screen flow points to (a double click on it opens that diagram).
  const links = list<Input>(input.nodes).flatMap((n) => {
    const to = str(n.layout)
    const target = to && r.project.diagrams.find((x) => (x.id === to || low(x.name) === low(to)) && x.type === 'wireframe')
    return target ? [{ name: low(str(n.name)), diagram: target.id }] : []
  })
  if (!links.length || !kindDef(c, 'screen').linkTo) return r
  return {
    ...r,
    project: {
      ...r.project,
      diagrams: r.project.diagrams.map((x) =>
        x.id === d.id ? { ...x, nodes: (x as BoxDiagram).nodes.map((n) => { const l = links.find((k) => k.name === low(n.name)); return l && kindDef(c, n.kind).linkTo ? { ...n, link: { diagram: l.diagram } } : n }) } : x,
      ),
    } as Project,
  }
}

const compKit: ApplyKit<CompNode, CompLink, ComponentDiagram> = {
  nodesKey: 'components',
  linksKey: 'links',
  kinds: ['component', 'interface'],
  linkTypes: ['provides', 'requires', 'dependency'],
  linkDefault: 'dependency',
  canHold: (n) => n.kind === 'component',
  make: (n, kind) => newCompNode(n, (kind as CompKind) ?? 'component', 0, 0),
  patch: (cur, n) => ({ ...cur, ...(n.stereotype !== undefined ? { stereotype: str(n.stereotype) } : {}), ...(n.note !== undefined ? { detail: str(n.note) } : {}) }),
  makeLine: (from, to, type) => newCompLink(from, to, type as CompLinkType),
  tidy: (d, parents) => tidyComponent(d, parents),
  parentOf: (d, n) => componentKit.parentOf(d, n),
}
export const componentApply = (p: Project, d: ComponentDiagram, input: Input): UmlResult => nestedApply(p, d, input, compKit)

// Timing diagram: lifelines by name (their states, top to bottom, and the changes), the messages between them at a moment.
export function timingApply(p: Project, d: TimingDiagram, input: Input): UmlResult {
  let ls: TimingLine[] = [...d.lines]
  const byName = (n: unknown) => ls.find((x) => low(x.name) === low(str(n)))
  for (const l of list<Input>(input.lines)) {
    if (!str(l.name)) return bad(p, 'every line needs a name')
    const cur = byName(l.name)
    const base: TimingLine = cur ?? { ...newTimingLine(ls.length + 1, 40, 40 + ls.length * 120), name: str(l.name), states: '' }
    const states = l.states !== undefined ? lines(l.states) : base.states || lines(['待機', '処理中'])
    const names = states.split('\n')
    const changes = l.changes !== undefined ? list<Input>(l.changes) : base.changes
    for (const c of changes) if (typeof c.at !== 'number' || !names.includes(str(c.state))) return bad(p, `line "${str(l.name)}": each change needs a number \`at\` and a \`state\` that is one of its states (${names.join(', ')})`)
    const next: TimingLine = { ...base, states, changes: changes.map((c) => ({ at: c.at as number, state: str(c.state) })).sort((a, b) => a.at - b.at) }
    ls = cur ? ls.map((x) => (x.id === cur.id ? next : x)) : [...ls, next]
  }
  // Under each other, as high as their states.
  let y = 40
  ls = ls.map((l) => {
    const at = { ...l, x: 40, y }
    y += Math.max(1, l.states.split('\n').filter(Boolean).length) * 26 + 40
    return at
  })
  let messages = [...d.messages]
  for (const m of list<Input>(input.messages)) {
    const a = ls.find((x) => low(x.name) === low(str(m.from)))
    const b = ls.find((x) => low(x.name) === low(str(m.to)))
    if (!a || !b) return bad(p, `message ${str(m.from)} → ${str(m.to)}: both ends must be lines of this diagram (give them in lines too)`)
    const at = typeof m.at === 'number' ? m.at : 0
    const label = str(m.label)
    const until = typeof m.until === 'number' && m.until > at ? m.until : undefined
    if (!messages.some((x) => x.from === a.id && x.to === b.id && x.at === at && x.label === label)) messages = [...messages, { id: uid(), detail: '', from: a.id, to: b.id, at, ...(until !== undefined ? { until } : {}), label }]
  }
  const ticks = typeof input.ticks === 'number' && input.ticks > 0 ? Math.round(input.ticks) : Math.max(d.ticks, ...ls.flatMap((l) => l.changes.map((c) => c.at + 2)), ...messages.map((m) => (m.until ?? m.at) + 2))
  let markers = [...(d.markers ?? [])]
  for (const m of list<Input>(input.markers)) {
    if (typeof m.at !== 'number' || m.at < 0) return bad(p, 'each marker needs a number `at` (0 or more)')
    const label = str(m.label)
    const cur = markers.find((x) => x.at === m.at && (!label || x.label === label)) ?? markers.find((x) => label && x.label === label)
    const next = { id: cur?.id ?? uid(), at: m.at as number, label, ...(m.dashed ? { dashed: true } : {}) }
    markers = cur ? markers.map((x) => (x.id === cur.id ? next : x)) : [...markers, next]
  }
  const ticksFor = Math.max(0, ...markers.map((m) => Math.ceil(m.at) + 1))
  const next: TimingDiagram = { ...d, lines: ls, messages, ...(markers.length ? { markers } : {}), ticks: Math.max(ticks, ticksFor), unit: input.unit !== undefined ? str(input.unit) : d.unit }
  return { project: { ...p, diagrams: p.diagrams.map((x) => (x.id === d.id ? next : x)) }, output: JSON.stringify({ ok: true, lines_in_diagram: ls.length, messages_in_diagram: messages.length, markers_in_diagram: markers.length, ticks: next.ticks }) }
}
