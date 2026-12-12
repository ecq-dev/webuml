import { graphBoard, type GraphGrow, type GraphSpec } from '../../board/GraphBoard'
import { tr } from '../../i18n'
import type { ActivityDiagram, ActivityFlow, ActivityKind, ActivityLane, ActivityNode } from '../../types'
import { actEdgeTypes, actNodeTypes } from './flow'
import { laneOf, snapLane, hasLabel, KIND_NAME, newActivityNode, newFlow, newLane } from './model'
import { FlowPanel, LanePanel, NodePanel } from './Panels'

// The activity diagram's board: what is particular to it, handed to the shared graph board.

const KIND_ICON: Record<ActivityKind, string> = {
  start: 'M12 7a5 5 0 100 10 5 5 0 000-10z',
  end: 'M12 4a8 8 0 100 16 8 8 0 000-16z M12 9a3 3 0 100 6 3 3 0 000-6z',
  action: 'M4 8h16v8H4z',
  decision: 'M12 3l9 9-9 9-9-9z',
  bar: 'M3 11h18v3H3z',
  object: 'M5 6h14v12H5z M5 10h14',
}
const LANE_ICON = 'M4 4h16v16H4z M9.3 4v16 M14.7 4v16'

// A new node goes below the selected one, beside the others when it already leads somewhere (a decision, a fork).
const below = (kind: 'action' | 'decision' | 'end' | 'object', label: string): GraphGrow<ActivityNode> => ({
  key: kind,
  label,
  icon: KIND_ICON[kind],
  kind,
  place: (s, size, siblings) => ({ x: s.x + size.width / 2 - (kind === 'action' || kind === 'object' ? 70 : kind === 'decision' ? 24 : 12) + siblings * 200, y: s.y + size.height + 60 }),
  step: { x: 0, y: 60 },
  arrow: 'out',
})
const GROWS = [below('action', tr('アクション')), below('object', tr('オブジェクト')), below('decision', tr('次の分岐')), below('end', tr('次の終了'))]

const spec: GraphSpec<ActivityNode, ActivityFlow, ActivityLane> = {
  frames: {
    key: 'lanes',
    type: 'lane',
    rfNode: (l, o) => ({
      id: l.id,
      type: 'lane',
      position: { x: l.x, y: l.y },
      width: l.w,
      height: l.h,
      zIndex: -1,
      dragHandle: '.act-lane-title',
      data: { lane: l, onResizeStart: o.onResizeStart },
      selected: o.selected,
    }),
    make: newLane,
    paneKind: { kind: 'lane', label: tr('スイムレーン'), icon: LANE_ICON },
    carries: (l, n, size) => laneOf([l], n, size) !== undefined,
    snap: snapLane,
    Panel: LanePanel,
  },
  nodesKey: 'nodes',
  edgesKey: 'flows',
  nodeType: 'act',
  edgeType: 'actflow',
  noteEdgeType: 'actnotelink',
  nodeTypes: actNodeTypes,
  edgeTypes: actEdgeTypes,
  kindOf: (n) => n.kind,
  rfNode: (n, o) => ({ id: n.id, type: 'act', position: { x: n.x, y: n.y }, data: { node: n }, selected: o.selected, measured: o.measured }),
  lineShapes: true,
  rfEdge: (f, a, b, selected) => ({ id: f.id, source: f.from, target: f.to, type: 'actflow', data: { flow: f, fromKind: a.kind, toKind: b.kind }, selected }),
  size: { width: 140, height: 44 },
  makeNode: (kind, existing, x, y) => newActivityNode(existing.filter((n) => n.kind === 'action').length + 1, kind as ActivityKind, x, y),
  makeEdge: (from, to) => newFlow(from, to),
  canConnect: (edges, from, to) => !edges.some((f) => f.from === from && f.to === to),
  swap: (f) => ({ from: f.to, to: f.from }),
  paneKinds: (['action', 'decision', 'start', 'end', 'bar', 'object'] as const).map((k) => ({ kind: k, label: KIND_NAME(k), icon: KIND_ICON[k] })),
  grows: (n) => (n.kind === 'end' ? [] : GROWS),
  // Start and end marks have nothing to edit.
  editable: (n) => hasLabel(n.kind) || n.kind === 'bar',
  name: (n) => n.label || KIND_NAME(n.kind),
  hint: tr('空いている所をダブルクリックすると、開始やアクションを追加するアイコンが出ます'),
  NodePanel: ({ node, ...p }) => <NodePanel node={node} {...p} />,
  EdgePanel: ({ edge, ...p }) => <FlowPanel flow={edge} {...p} />,
}

export const ActivityBoard = graphBoard<ActivityDiagram, ActivityNode, ActivityFlow, ActivityLane>(spec)
