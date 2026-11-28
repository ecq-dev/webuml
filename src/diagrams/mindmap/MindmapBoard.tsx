import { graphBoard, type GraphGrow, type GraphSpec } from '../../board/GraphBoard'
import { tr } from '../../i18n'
import type { Branch, MindmapDiagram, Topic } from '../../types'
import { mmEdgeTypes, mmNodeTypes } from './flow'
import { hiddenIds, isAncestor, newBranch, newTopic } from './model'
import { MindmapTools } from './Finder'
import { BranchPanel, TopicPanel } from './Panels'

// The mind map's board: what is particular to it, handed to the shared graph board.

const ICON = 'M4 8h16v8H4z'
const RIGHT = 'M3 12h10 M13 8h8v8h-8z'
const LEFT = 'M21 12H11 M3 8h8v8H3z'

// A new topic goes beside the selected one (the next free spot below when it already has children).
const child = (key: string, label: string, icon: string, side: 1 | -1): GraphGrow<Topic> => ({
  key,
  label,
  icon,
  kind: 'topic',
  place: (s, size) => ({ x: side > 0 ? s.x + size.width + 90 : s.x - 210, y: s.y }),
  step: { x: 0, y: 52 },
  arrow: 'out',
})
const GROWS = [child('right', tr('子トピック(右)'), RIGHT, 1), child('left', tr('子トピック(左)'), LEFT, -1)]

const spec: GraphSpec<Topic, Branch> = {
  nodesKey: 'topics',
  edgesKey: 'branches',
  nodeType: 'topic',
  edgeType: 'branch',
  noteEdgeType: 'mmnotelink',
  nodeTypes: mmNodeTypes,
  edgeTypes: mmEdgeTypes,
  rfNode: (t, o) => ({ id: t.id, type: 'topic', position: { x: t.x, y: t.y }, data: { topic: t, root: !o.edges.some((b) => !b.rel && b.to === t.id) }, selected: o.selected, measured: o.measured }),
  rfEdge: (b, _a, _to, selected) => ({ id: b.id, source: b.from, target: b.to, type: 'branch', data: { branch: b, root: false }, selected }),
  hidden: (topics, branches) => hiddenIds(topics, branches),
  Tools: MindmapTools,
  findIsTool: true,
  size: { width: 120, height: 36 },
  makeNode: (_kind, existing, x, y) => newTopic(existing.length + 1, x, y),
  makeEdge: (from, to) => newBranch(from, to),
  // Two topics are joined once. Where a branch is not allowed (the target has a parent, or it would make a loop) the line is a relation line.
  canConnect: (edges, from, to) => !edges.some((b) => (b.from === from && b.to === to) || (b.from === to && b.to === from)),
  connectAs: (edges, from, to, cur) => (cur?.rel || edges.some((b) => !b.rel && b.to === to) || isAncestor(edges, to, from) ? { rel: true } : { rel: false }),
  // Swapping parent and child could give a topic two parents or make a loop, so a branch keeps its direction; a relation line may turn over.
  swap: (e) => (e.rel ? { from: e.to, to: e.from } : {}),
  paneKinds: [{ kind: 'topic', label: tr('トピック'), icon: ICON }],
  grows: () => GROWS,
  editable: () => true,
  name: (t) => t.text || tr('(無題)'),
  hint: tr('空いている所をダブルクリックすると、中心のトピックを追加するアイコンが出ます'),
  NodePanel: TopicPanel,
  EdgePanel: BranchPanel,
}

export const MindmapBoard = graphBoard<MindmapDiagram, Topic, Branch>(spec)
