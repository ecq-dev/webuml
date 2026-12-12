import { containerLayer, holdsCentre } from '../../board/containment'
import { graphBoard, type GraphGrow, type GraphSpec } from '../../board/GraphBoard'
import { tr } from '../../i18n'
import type { StateDiagram, StateKind, StateNode, StateTransition } from '../../types'
import { stEdgeTypes, stNodeTypes } from './flow'
import { hasName, KIND_NAME, newStateNode, newTransition, NODE_SIZE } from './model'
import { StateNodePanel, TransitionPanel } from './Panels'

// The state machine diagram's board: what is particular to it, handed to the shared graph board.

const ICON: Record<StateKind, string> = {
  state: 'M4 8a3 3 0 013-3h10a3 3 0 013 3v8a3 3 0 01-3 3H7a3 3 0 01-3-3z M4 11h16',
  initial: 'M12 7a5 5 0 100 10 5 5 0 000-10z',
  final: 'M12 4a8 8 0 100 16 8 8 0 000-16z M12 9a3 3 0 100 6 3 3 0 000-6z',
  choice: 'M12 3l9 9-9 9-9-9z',
  fork: 'M3 10h18v3H3z M12 4v6 M7 13l-3 7 M17 13l3 7',
  join: 'M3 11h18v3H3z M4 4l3 7 M20 4l-3 7 M12 14v6',
}
const SELF = 'M8 18a6 6 0 116-8 M14 10l-1-4 M14 10l-4 0 M6 18h12'

// A new node goes below the selected one, beside the others when it already leads somewhere.
const below = (kind: StateKind, label: string): GraphGrow<StateNode> => ({
  key: kind,
  label,
  icon: ICON[kind],
  kind,
  place: (s, size, siblings) => ({ x: s.x + size.width / 2 - (kind === 'state' || kind === 'fork' || kind === 'join' ? 70 : 12) + siblings * 200, y: s.y + size.height + 70 }),
  step: { x: 0, y: 70 },
  arrow: 'out',
})
const GROWS = [below('state', tr('状態')), below('choice', tr('分岐(選択)')), below('fork', tr('フォーク')), below('join', tr('ジョイン')), below('final', tr('終了'))]

const spec: GraphSpec<StateNode, StateTransition> = {
  nodesKey: 'states',
  edgesKey: 'transitions',
  nodeType: 'st',
  edgeType: 'sttrans',
  noteEdgeType: 'stnotelink',
  nodeTypes: stNodeTypes,
  edgeTypes: stEdgeTypes,
  kindOf: (n) => n.kind,
  rfNode: (n, o) => {
    const holds = n.w > 0 && o.nodes.some((m) => m.id !== n.id && holdsCentre(n, m, NODE_SIZE))
    const base = { id: n.id, type: 'st', position: { x: n.x, y: n.y }, data: { node: n, holds, onResizeStart: o.checkpoint }, selected: o.selected }
    if (n.w <= 0) return { ...base, measured: o.measured }
    // `measured` is given too: without it React Flow forgets where the handles are each time the box is rebuilt (a drag), and the lines to it vanish until the diagram is opened again.
    const sized = { ...base, width: n.w, height: n.h, measured: { width: n.w, height: n.h } }
    // A state that holds others lies behind them (smaller ones above larger ones); only its head and grip take the pointer (see .st-container).
    return holds ? { ...sized, zIndex: containerLayer(n), className: 'st-container', dragHandle: '.st-head' } : sized
  },
  containers: { size: (n) => (n.w > 0 ? { width: n.w, height: n.h } : undefined), resized: (_n, s) => ({ w: Math.round(s.width), h: Math.round(s.height) }) },
  lineShapes: true,
  rfEdge: (t, a, b, selected, _i, d) => ({
    id: t.id,
    source: t.from,
    target: t.to,
    type: 'sttrans',
    // Several transitions of a state to itself lie side by side.
    data: { transition: t, fromKind: a.kind, toKind: b.kind, loop: t.from === t.to ? (d as StateDiagram).transitions.filter((x) => x.from === t.from && x.to === t.from).indexOf(t) : 0 },
    selected,
  }),
  selfLoops: true,
  size: NODE_SIZE,
  makeNode: (kind, existing, x, y) => newStateNode(existing.filter((s) => s.kind === 'state').length + 1, kind as StateKind, x, y),
  makeEdge: (from, to) => newTransition(from, to),
  canConnect: () => true,
  swap: (t) => ({ from: t.to, to: t.from }),
  paneKinds: (['state', 'initial', 'choice', 'fork', 'join', 'final'] as const).map((k) => ({ kind: k, label: KIND_NAME(k), icon: ICON[k] })),
  grows: (n) => (n.kind === 'final' ? [] : GROWS),
  // A transition from a state to itself (an event handled without leaving it).
  actions: (n, o) =>
    n.kind === 'state'
      ? [{ key: 'self', label: tr('自己遷移を追加'), icon: SELF, run: () => o.edit((d: StateDiagram) => ({ ...d, transitions: [...d.transitions, newTransition(n.id, n.id)] })) }]
      : [],
  // The start and end marks have nothing to edit.
  editable: (n) => hasName(n.kind) || n.kind === 'choice',
  name: (n) => n.name || KIND_NAME(n.kind),
  hint: tr('空いている所をダブルクリックすると、状態や開始を追加するアイコンが出ます'),
  NodePanel: StateNodePanel,
  EdgePanel: TransitionPanel,
}

export const StateBoard = graphBoard<StateDiagram, StateNode, StateTransition>(spec)
