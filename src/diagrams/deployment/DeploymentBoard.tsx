import { containerLayer, holdsCentre } from '../../board/containment'
import { graphBoard, type GraphGrow, type GraphSpec } from '../../board/GraphBoard'
import { tr } from '../../i18n'
import type { DeploymentDiagram, DeployKind, DeployLink, DeployNode } from '../../types'
import { depEdgeTypes, depNodeTypes } from './flow'
import { KIND_NAME, newDeployLink, newDeployNode, NODE_SIZE } from './model'
import { DeployLinkPanel, DeployNodePanel } from './Panels'

// The deployment diagram's board: what is particular to it, handed to the shared graph board.

const ICON: Record<DeployKind, string> = {
  node: 'M4 9h12v11H4z M4 9l4-4h12v11l-4 4 M16 9l4-4',
  device: 'M3 5h18v11H3z M8 20h8 M12 16v4',
  environment: 'M4 9h12v11H4z M4 9l4-4h12v11l-4 4 M16 9l4-4 M8 14h4',
  component: 'M7 5h13v14H7z M4 8h6v3H4z M4 13h6v3H4z',
  database: 'M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3z M5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6 M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3',
}

const grow = (key: string, kind: DeployKind, label: string, dx: number): GraphGrow<DeployNode> => ({
  key,
  label,
  icon: ICON[kind],
  kind,
  place: (s, size) => ({ x: s.x + size.width + 120, y: s.y + dx }),
  step: { x: 0, y: 140 },
  arrow: 'out',
})
const GROWS = [grow('node', 'node', tr('ノード'), 0), grow('component', 'component', tr('コンポーネント'), 0)]

const spec: GraphSpec<DeployNode, DeployLink> = {
  nodesKey: 'nodes',
  edgesKey: 'links',
  nodeType: 'dep',
  edgeType: 'deplink',
  noteEdgeType: 'depnotelink',
  nodeTypes: depNodeTypes,
  edgeTypes: depEdgeTypes,
  kindOf: (n) => n.kind,
  rfNode: (n, o) => {
    const holds = n.w > 0 && o.nodes.some((m) => m.id !== n.id && holdsCentre(n, m, NODE_SIZE))
    const base = { id: n.id, type: 'dep', position: { x: n.x, y: n.y }, data: { node: n, holds, onResizeStart: o.checkpoint }, selected: o.selected }
    if (n.w <= 0) return { ...base, measured: o.measured }
    // `measured` is given too: without it React Flow forgets where the handles are each time the box is rebuilt (a drag), and the lines to it vanish until the diagram is opened again.
    const sized = { ...base, width: n.w, height: n.h, measured: { width: n.w, height: n.h } }
    // A node that holds others lies behind them (smaller ones above larger ones); only its head and resize handles take the pointer (see .dep-container).
    return holds ? { ...sized, zIndex: containerLayer(n), className: 'dep-container', dragHandle: '.dep-head' } : sized
  },
  containers: { size: (n) => (n.w > 0 ? { width: n.w, height: n.h } : undefined), resized: (_n, s) => ({ w: Math.round(s.width), h: Math.round(s.height) }) },
  lineShapes: true,
  rfEdge: (l, _a, _b, selected) => ({ id: l.id, source: l.from, target: l.to, type: 'deplink', data: { link: l }, selected }),
  size: NODE_SIZE,
  makeNode: (kind, existing, x, y) => newDeployNode(existing.length + 1, kind as DeployKind, x, y),
  // A component and a node are not joined by a communication path (that is for nodes): the line becomes a «deploy» dependency from the component to the node.
  makeEdge: (from, to, _how, nodes) => {
    const a = nodes.find((n) => n.id === from)
    const b = nodes.find((n) => n.id === to)
    if (a && b && (a.kind === 'component') !== (b.kind === 'component'))
      return { ...newDeployLink(a.kind === 'component' ? from : to, a.kind === 'component' ? to : from, 'dependency'), label: '«deploy»' }
    return newDeployLink(from, to)
  },
  canConnect: (edges, from, to) => !edges.some((l) => (l.from === from && l.to === to) || (l.from === to && l.to === from)),
  swap: (l) => ({ from: l.to, to: l.from }),
  paneKinds: (['node', 'device', 'environment', 'database', 'component'] as const).map((k) => ({ kind: k, label: KIND_NAME(k), icon: ICON[k] })),
  grows: () => GROWS,
  editable: () => true,
  name: (n) => n.name,
  hint: tr('空いている所をダブルクリックすると、ノードやデータベースを追加するアイコンが出ます'),
  NodePanel: DeployNodePanel,
  EdgePanel: DeployLinkPanel,
}

export const DeploymentBoard = graphBoard<DeploymentDiagram, DeployNode, DeployLink>(spec)
