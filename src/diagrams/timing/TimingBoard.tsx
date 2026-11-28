import { graphBoard, type EdgePanelProps, type GraphSpec, type NodePanelProps } from '../../board/GraphBoard'
import { tr } from '../../i18n'
import type { TimingDiagram, TimingLine, TimingMessage } from '../../types'
import { Bubble, DetailField, Header } from '../../ui'
import { timingEdgeTypes, timingNodeTypes } from './flow'
import { MarkerLayer } from './Markers'
import { addState, newTimingLine, newTimingMarker, newTimingMessage, withState } from './model'
import { StateLayer } from './States'
import type { BoardProps } from '../types'

const ICON = 'M3 16h5V8h6v8h7'
const STATE_ICON = 'M3 8h7v8h11 M17 4v6 M14 7h6'

function LinePanel({ node, set, onDelete, onClose, diagram, edit }: NodePanelProps<TimingLine>) {
  const d = diagram as TimingDiagram
  return (
    <Bubble onClose={onClose}>
      <Header title={tr('ライフライン')} onClose={onClose} />
      <div className="panel-body">
        <label className="f">
          {tr('名前')}
          <input type="text" value={node.name} autoFocus placeholder={tr('例: 注文サービス')} onChange={(e) => set({ name: e.target.value }, 'name')} />
        </label>
        <div className="dim">{tr('状態は、図の状態名をクリックして選び、1つずつ編集・並べ替え・削除します。追加はアイコンの「状態を追加」から')}</div>
        <div className="dim">{tr('図のマス目をクリックすると、その時刻からその状態になります。別のライフラインのマス目までドラッグすると、メッセージを引けます(後の時刻なら斜め)')}</div>
        <div className="row">
          <label className="f" style={{ flex: 1 }}>
            {tr('時間の長さ(図全体)')}
            <input type="number" min={1} max={200} value={d.ticks} onChange={(e) => edit((x: TimingDiagram) => ({ ...x, ticks: Math.max(1, Math.min(200, Number(e.target.value) || 1)) }))} />
          </label>
          <label className="f" style={{ flex: 1 }}>
            {tr('単位(図全体)')}
            <input type="text" value={d.unit} placeholder="ms" onChange={(e) => edit((x: TimingDiagram) => ({ ...x, unit: e.target.value }))} />
          </label>
        </div>
        <DetailField value={node.detail ?? ''} onChange={(v) => set({ detail: v }, 'detail')} />
        <button className="btn danger" onClick={onDelete}>
          {tr('削除')}
        </button>
      </div>
    </Bubble>
  )
}

function MessagePanel({ edge, from, to, set, onSwap, onDelete, onClose }: EdgePanelProps<TimingMessage>) {
  return (
    <Bubble onClose={onClose}>
      <Header title={tr('メッセージ')} onClose={onClose} />
      <div className="panel-body">
        <div>
          <b>{from}</b> → <b>{to}</b>
        </div>
        <label className="f">
          {tr('内容')}
          <input type="text" value={edge.label} autoFocus onChange={(e) => set({ label: e.target.value }, 'label')} />
        </label>
        <label className="f">
          {tr('時刻')}
          <input type="number" min={0} value={edge.at} onChange={(e) => set({ at: Math.max(0, Number(e.target.value) || 0) }, 'at')} />
        </label>
        <label className="f">
          {tr('到着の時刻(斜めの矢印にする。空欄なら同じ時刻)')}
          <input type="number" min={0} step={0.1} value={edge.until ?? ''} onChange={(e) => set({ until: Number(e.target.value) > edge.at ? Number(e.target.value) : undefined }, 'until')} />
        </label>
        <DetailField value={edge.detail ?? ''} onChange={(v) => set({ detail: v }, 'detail')} />
        <div className="row">
          <button className="btn" onClick={onSwap}>
            {tr('向きを入れ替え')}
          </button>
          <button className="btn danger" onClick={onDelete}>
            {tr('削除')}
          </button>
        </div>
      </div>
    </Bubble>
  )
}

const spec: GraphSpec<TimingLine, TimingMessage> = {
  nodesKey: 'lines',
  edgesKey: 'messages',
  nodeType: 'tm',
  edgeType: 'tmmsg',
  noteEdgeType: 'tmnotelink',
  nodeTypes: timingNodeTypes,
  edgeTypes: timingEdgeTypes,
  rfNode: (l, o) => {
    const d = o.diagram as TimingDiagram
    return {
      id: l.id,
      type: 'tm',
      position: { x: l.x, y: l.y },
      data: { line: l, ticks: d.ticks, unit: d.unit, setState: (at: number, state: string) => o.edit((x: TimingDiagram) => ({ ...x, lines: x.lines.map((m) => (m.id === l.id ? withState(m, at, state) : m)) })),
        connect: (to: string, at: number, until: number) => o.edit((x: TimingDiagram) => ({ ...x, messages: [...x.messages, { ...newTimingMessage(l.id, to), at, ...(until > at ? { until } : {}) }] })),
      },
      selected: o.selected,
      measured: o.measured,
    }
  },
  rfEdge: (m, _a, _b, selected, _i, _d, edit) => ({ id: m.id, source: m.from, target: m.to, type: 'tmmsg', data: { message: m, move: (at: number, until?: number) => edit((x: TimingDiagram) => ({ ...x, messages: x.messages.map((o) => (o.id === m.id ? { ...o, at, until: until !== undefined && until > at ? until : undefined } : o)) })),
      relink: (end: 'from' | 'to', line: string) => edit((x: TimingDiagram) => ({ ...x, messages: x.messages.map((o) => (o.id === m.id && o[end === 'from' ? 'to' : 'from'] !== line ? { ...o, [end]: line } : o)) })),
    }, selected, zIndex: 1001 }),
  size: { width: 640, height: 90 },
  makeNode: (_kind, existing, x, y) => newTimingLine(existing.length + 1, x, y),
  makeEdge: (from, to) => newTimingMessage(from, to),
  canConnect: () => true,
  edgeGrips: false,
  swap: (m) => ({ from: m.to, to: m.from }),
  paneKinds: [{ kind: 'line', label: tr('ライフライン'), icon: ICON }],
  grows: () => [{ key: 'next', label: tr('下にライフラインを追加'), icon: ICON, kind: 'line', place: (s, size) => ({ x: s.x, y: s.y + size.height + 24 }), step: { x: 0, y: 110 }, arrow: 'out' }],
  editable: () => true,
  name: (l) => l.name || tr('ライフライン'),
  hint: tr('空いている所をダブルクリックすると、ライフラインを追加するアイコンが出ます'),
  actions: (l, o) => [
    { key: 'state', label: tr('状態を追加'), icon: STATE_ICON, run: () => o.edit((x: TimingDiagram) => ({ ...x, lines: x.lines.map((m) => (m.id === l.id ? addState(m) : m)) })) },
    { key: 'marker', label: tr('時刻マーカーを追加'), icon: 'M12 3v18 M8 6h8', run: () => o.edit((x: TimingDiagram) => ({ ...x, markers: [...(x.markers ?? []), newTimingMarker(Math.max(1, Math.round(x.ticks / 2)))] })) },
  ],
  Overlay: ({ diagram, nodes, edit }) => <MarkerLayer diagram={diagram} nodes={nodes} edit={edit} />,
  NodePanel: LinePanel,
  EdgePanel: MessagePanel,
}

const Inner = graphBoard<TimingDiagram, TimingLine, TimingMessage>(spec)

// The board, with the states of the lifelines chosen one by one (./States.tsx).
export function TimingBoard(props: BoardProps<TimingDiagram>) {
  return (
    <StateLayer {...props}>
      <Inner {...props} />
    </StateLayer>
  )
}
