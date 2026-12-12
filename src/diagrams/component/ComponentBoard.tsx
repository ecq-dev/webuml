import { containerLayer, holdsCentre } from '../../board/containment'
import { graphBoard, type GraphGrow, type GraphSpec } from '../../board/GraphBoard'
import { tr } from '../../i18n'
import type { ComponentDiagram, CompKind, CompLink, CompLinkType, CompNode } from '../../types'
import { compEdgeTypes, compNodeTypes } from './flow'
import { KIND_NAME, newCompLink, newCompNode, NODE_SIZE } from './model'
import { CompLinkPanel, CompNodePanel } from './Panels'

// The component diagram's board: what is particular to it, handed to the shared graph board.

const ICON: Record<CompKind, string> = {
  component: 'M8 5h12v14H8z M4 8h7v3H4z M4 13h7v3H4z',
  interface: 'M12 8a4 4 0 100 8 4 4 0 000-8z M4 12h4',
}
const ICON_REQUIRES = 'M15 7a5 5 0 010 10 M4 12h11'

const grow = (key: string, label: string, kind: CompKind, how: CompLinkType, arrow: 'out' | 'in', icon: string, dy = 0): GraphGrow<CompNode> => ({
  key,
  label,
  icon,
  kind,
  place: (s, size) => ({ x: s.x + size.width + 100, y: s.y + dy }),
  step: { x: 0, y: 100 },
  arrow,
  how,
})
const OF_COMPONENT = [
  grow('provides', tr('提供するインターフェース'), 'interface', 'provides', 'out', ICON.interface),
  grow('requires', tr('要求するインターフェース'), 'interface', 'requires', 'out', ICON_REQUIRES, 80),
  grow('uses', tr('利用するコンポーネント'), 'component', 'dependency', 'out', ICON.component, 160),
]
const OF_INTERFACE = [
  grow('impl', tr('提供するコンポーネント'), 'component', 'provides', 'in', ICON.component),
  grow('user', tr('要求するコンポーネント'), 'component', 'requires', 'in', ICON.component, 100),
]

const spec: GraphSpec<CompNode, CompLink> = {
  nodesKey: 'components',
  edgesKey: 'links',
  nodeType: 'comp',
  edgeType: 'complink',
  noteEdgeType: 'compnotelink',
  nodeTypes: compNodeTypes,
  edgeTypes: compEdgeTypes,
  kindOf: (n) => n.kind,
  rfNode: (n, o) => {
    const holds = n.kind === 'component' && n.w > 0 && o.nodes.some((m) => m.id !== n.id && holdsCentre(n, m, NODE_SIZE))
    const base = { id: n.id, type: 'comp', position: { x: n.x, y: n.y }, data: { node: n, holds, onResizeStart: o.checkpoint }, selected: o.selected }
    if (n.kind !== 'component' || n.w <= 0) return { ...base, measured: o.measured }
    // `measured` is given too: without it React Flow forgets where the handles are each time the box is rebuilt (a drag), and the lines to it vanish until the diagram is opened again.
    const sized = { ...base, width: n.w, height: n.h, measured: { width: n.w, height: n.h } }
    // A component that holds others lies behind them (smaller ones above larger ones); only its head and grip take the pointer (see .comp-container).
    return holds ? { ...sized, zIndex: containerLayer(n), className: 'comp-container', dragHandle: '.comp-head' } : sized
  },
  containers: { size: (n) => (n.kind === 'component' && n.w > 0 ? { width: n.w, height: n.h } : undefined), resized: (_n, s) => ({ w: Math.round(s.width), h: Math.round(s.height) }) },
  lineShapes: true,
  rfEdge: (l, a, b, selected) => ({ id: l.id, source: l.from, target: l.to, type: 'complink', data: { link: l, fromKind: a.kind, toKind: b.kind }, selected }),
  size: NODE_SIZE,
  makeNode: (kind, existing, x, y) => newCompNode(existing.filter((c) => c.kind === kind).length + 1, kind as CompKind, x, y),
  makeEdge: (from, to, how) => newCompLink(from, to, (how as CompLinkType) ?? 'dependency'),
  canConnect: (edges, from, to) => !edges.some((l) => l.from === from && l.to === to),
  swap: (l) => ({ from: l.to, to: l.from }),
  paneKinds: (['component', 'interface'] as const).map((k) => ({ kind: k, label: KIND_NAME(k), icon: ICON[k] })),
  grows: (n) => (n.kind === 'interface' ? OF_INTERFACE : OF_COMPONENT),
  editable: () => true,
  name: (n) => n.name || KIND_NAME(n.kind),
  hint: tr('空いている所をダブルクリックすると、コンポーネントやインターフェースを追加するアイコンが出ます'),
  NodePanel: CompNodePanel,
  EdgePanel: CompLinkPanel,
}

export const ComponentBoard = graphBoard<ComponentDiagram, CompNode, CompLink>(spec)
