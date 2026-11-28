import type { ComponentType } from 'react'
import { containerLayer, holdsCentre } from '../../board/containment'
import { graphBoard, type GraphSpec } from '../../board/GraphBoard'
import { tr } from '../../i18n'
import type { BoxDiagram, BoxLink, BoxNode, Project } from '../../types'
import { boxEdgeTypes, boxNodeTypes, type BoxEnd } from './flow'
import { boxTitle, kindDef, linkDef, newBoxLink, newBoxNode, sizeOf, type BoxConfig } from './kit'
import { boxLinkPanel, boxNodePanel } from './Panels'

// The board of a kind described by a configuration: what is particular to it goes to the shared graph board.
export function boxBoard(c: BoxConfig, Overlay?: GraphSpec<BoxNode, BoxLink>['Overlay']) {
  const round = (n: BoxNode | undefined): BoxEnd => {
    const k = n && kindDef(c, n.kind)
    if (k?.edge) return k.edge
    return k?.shape === 'circle' || k?.shape === 'final' || k?.shape === 'ellipse' || k?.shape === 'diamond' ? 'round' : 'box'
  }
  const spec: GraphSpec<BoxNode, BoxLink> = {
    nodesKey: 'nodes',
    edgesKey: 'links',
    nodeType: 'bx',
    edgeType: 'bxlink',
    noteEdgeType: 'bxnotelink',
    nodeTypes: boxNodeTypes,
    edgeTypes: boxEdgeTypes,
    kindOf: (n) => n.kind,
    rfNode: (n, o) => {
      const k = kindDef(c, n.kind)
      const holds = !!k.holds && n.w > 0 && o.nodes.some((m) => m.id !== n.id && holdsCentre(n, m, sizeOf(c, m)))
      const project: Pick<Project, 'diagrams'> = o.project
      const base = { id: n.id, type: 'bx', position: { x: n.x, y: n.y }, data: { node: n, def: k, title: boxTitle(c, project, n), preview: c.preview?.(project, n) ?? [], holds, onResizeStart: o.checkpoint }, selected: o.selected }
      if (n.w <= 0) return { ...base, measured: o.measured }
      const sized = { ...base, width: n.w, height: n.h }
      // A box that holds others lies behind them; only its head and grip take the pointer (see .bx-container).
      return holds ? { ...sized, zIndex: containerLayer(n), className: 'bx-container', dragHandle: '.bx-head' } : sized
    },
    containers: { size: (n) => (kindDef(c, n.kind).holds && n.w > 0 ? { width: n.w, height: n.h } : undefined), resized: (_n, s) => ({ w: Math.round(s.width), h: Math.round(s.height) }) },
    rfEdge: (l, a, b, selected, _i, d) => ({ id: l.id, source: l.from, target: l.to, type: 'bxlink', data: { link: l, def: linkDef(c, l.type), fromRound: round(a), toRound: round(b), parallel: (d as BoxDiagram).links.some((x) => x.from === l.to && x.to === l.from) }, selected }),
    selfLoops: c.selfLoops,
    size: c.size,
    makeNode: (kind, existing, x, y) => newBoxNode(c, existing.filter((n) => n.kind === kind).length + 1, kind, x, y),
    makeEdge: (from, to, how) => newBoxLink(c, from, to, how),
    // A line out of a decision of a flowchart is named by its answer: the first "はい", the second "いいえ" (the user may change it).
    connectAs: (edges, from, _to, current, nodes) => {
      if (c.type !== 'flowchart' || current) return {}
      const n = nodes?.find((x) => x.id === from)
      return n?.kind === 'decision' ? { label: [tr('はい'), tr('いいえ')][edges.filter((l) => l.from === from).length] ?? '' } : {}
    },
    canConnect: (edges, from, to) => !edges.some((l) => l.from === from && l.to === to),
    swap: (l) => ({ from: l.to, to: l.from, fromEnd: l.toEnd, toEnd: l.fromEnd }),
    paneKinds: c.kinds.map((k) => ({ kind: k.key, label: k.label, icon: k.icon })),
    grows: (n) => {
      const next = kindDef(c, c.next?.(n) ?? n.kind)
      return [{ key: 'next', label: tr('つなげて追加'), icon: next.icon, kind: next.key, place: (s, size) => ({ x: s.x + size.width + 100, y: s.y }), step: { x: 0, y: 100 }, arrow: 'out' as const }]
    },
    editable: () => true,
    name: (n) => n.name || kindDef(c, n.kind).label,
    hint: c.hint,
    NodePanel: boxNodePanel(c),
    EdgePanel: boxLinkPanel(c),
    ...(Overlay ? { Overlay } : {}),
  }
  return graphBoard<BoxDiagram, BoxNode, BoxLink>(spec) as ComponentType<any>
}
