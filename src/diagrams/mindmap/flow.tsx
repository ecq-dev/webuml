import { BaseEdge, Handle, Position, useInternalNode, type Edge, type EdgeProps, type InternalNode, type Node, type NodeProps } from '@xyflow/react'
import type { Branch, Topic } from '../../types'
import { NoteLinkPath, NoteNode, type NoteRFNode } from '../../board/notes'
import { tr } from '../../i18n'
import { fadeOf, standing, type Standing } from './model'

export type TopicRFNode = Node<{ topic: Topic; root: boolean }, 'topic'>
export type BranchRFEdge = Edge<{ branch: Branch; root: boolean }, 'branch'>
export type MmNoteLinkEdge = Edge<{ noteId: string; targetId: string; kind: 'node' | 'link'; relTo?: string }, 'mmnotelink'>
export type MmAnyNode = TopicRFNode | NoteRFNode

const SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left]

const STANDING_NAME: Record<NonNullable<Standing>, string> = { done: tr('完了'), late: tr('遅れ'), today: tr('今日開始') }
// 'YYYY-MM-DDTHH:mm' as 'M/D HH:mm' (the time only when there is one).
const short = (w: string) => (w ? `${+w.slice(5, 7)}/${+w.slice(8, 10)}${w.length > 10 ? ' ' + w.slice(11) : ''}` : '')

function TopicView({ data }: NodeProps<TopicRFNode>) {
  const t = data.topic
  const st = standing(t)
  const pct = !t.done && t.progress > 0 ? `${t.progress}%` : ''
  const range = [t.start, t.end].some(Boolean) ? `${short(t.start)} 〜 ${short(t.end)}` : ''
  return (
    <div className={`mm-topic${data.root ? ' root' : ''}`} data-standing={st} style={st === 'done' ? { opacity: 1 - 0.7 * fadeOf(t) } : undefined}>
      {SIDES.map((s) => (
        <Handle key={s} type="source" position={s} id={s} className="uc-handle" />
      ))}
      {t.text || tr('(無題)')}
      {(st || range || pct) && (
        <small className="mm-meta">
          {st && <b>{STANDING_NAME[st]}</b>}
          {pct && <b>{pct}</b>}
          {range}
        </small>
      )}
      {!t.done && t.progress > 0 && <i className="mm-bar" style={{ width: `${t.progress}%` }} />}
    </div>
  )
}

type Box = { x: number; y: number; w: number; h: number }
const boxOf = (n: InternalNode): Box => ({ x: n.internals.positionAbsolute.x, y: n.internals.positionAbsolute.y, w: n.measured.width ?? 120, h: n.measured.height ?? 36 })

// A smooth curve that leaves the side of `a` facing `b` and arrives at the side of `b` facing `a`.
function curve(a: Box, b: Box) {
  const aRight = a.x + a.w
  const bRight = b.x + b.w
  let p1: { x: number; y: number }
  let p2: { x: number; y: number }
  let horizontal = true
  if (b.x >= aRight) ((p1 = { x: aRight, y: a.y + a.h / 2 }), (p2 = { x: b.x, y: b.y + b.h / 2 }))
  else if (bRight <= a.x) ((p1 = { x: a.x, y: a.y + a.h / 2 }), (p2 = { x: bRight, y: b.y + b.h / 2 }))
  else {
    horizontal = false
    const down = b.y >= a.y
    p1 = { x: a.x + a.w / 2, y: down ? a.y + a.h : a.y }
    p2 = { x: b.x + b.w / 2, y: down ? b.y : b.y + b.h }
  }
  const k = horizontal ? Math.abs(p2.x - p1.x) / 2 : Math.abs(p2.y - p1.y) / 2
  const c1 = horizontal ? { x: p1.x + Math.sign(p2.x - p1.x) * k, y: p1.y } : { x: p1.x, y: p1.y + Math.sign(p2.y - p1.y) * k }
  const c2 = horizontal ? { x: p2.x - Math.sign(p2.x - p1.x) * k, y: p2.y } : { x: p2.x, y: p2.y - Math.sign(p2.y - p1.y) * k }
  return { path: `M${p1.x},${p1.y} C${c1.x},${c1.y} ${c2.x},${c2.y} ${p2.x},${p2.y}`, p1, p2 }
}

function BranchEdge({ source, target, data, selected }: EdgeProps<BranchRFEdge>) {
  const s = useInternalNode(source)
  const t = useInternalNode(target)
  if (!s || !t || !data) return null
  return (
    <g className={`mm-branch${selected ? ' sel' : ''}${data.root ? ' thick' : ''}${data.branch.rel ? ' rel' : ''}`}>
      <BaseEdge path={curve(boxOf(s), boxOf(t)).path} interactionWidth={40} />
    </g>
  )
}

function MmNoteLink({ source, target, data }: EdgeProps<MmNoteLinkEdge>) {
  const n = useInternalNode(source)
  const t = useInternalNode(target)
  const t2 = useInternalNode(data?.relTo ?? target)
  if (!n || !t || !t2 || !data) return null
  const mid = (b: Box) => ({ cx: b.x + b.w / 2, cy: b.y + b.h / 2, w: b.w, h: b.h })
  const nb = mid(boxOf(n))
  const tb = mid(boxOf(t))
  const edge = (b: ReturnType<typeof mid>, tx: number, ty: number) => {
    const dx = tx - b.cx
    const dy = ty - b.cy
    if (!dx && !dy) return { x: b.cx, y: b.cy }
    const k = 0.5 / Math.max(Math.abs(dx) / b.w, Math.abs(dy) / b.h)
    return { x: b.cx + dx * k, y: b.cy + dy * k }
  }
  let end: { x: number; y: number }
  let dot = false
  if (data.kind === 'link') {
    const b2 = mid(boxOf(t2))
    end = { x: (tb.cx + b2.cx) / 2, y: (tb.cy + b2.cy) / 2 }
    dot = true
  } else end = edge(tb, nb.cx, nb.cy)
  return <NoteLinkPath start={edge(nb, end.x, end.y)} end={end} dot={dot} />
}

export const mmNodeTypes = { topic: TopicView, note: NoteNode }
export const mmEdgeTypes = { branch: BranchEdge, mmnotelink: MmNoteLink }
