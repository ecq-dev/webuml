import { Bubble, Header, DetailField } from '../../ui'
import { tr } from '../../i18n'
import type { Participant, SequenceMessage } from '../../types'
import type { EdgePanelProps, NodePanelProps } from '../../board/GraphBoard'
import { KIND_NAME, MESSAGE_KINDS, MESSAGE_NAME } from './model'

export function ParticipantPanel({ node, set, onDelete, onClose }: NodePanelProps<Participant>) {
  return (
    <Bubble onClose={onClose}>
      <Header title={KIND_NAME(node.kind)} onClose={onClose} />
      <div className="panel-body">
        <label className="f">
          {tr('名前')}
          <input type="text" value={node.name} autoFocus placeholder={tr('例: 注文サービス')} onChange={(e) => set({ name: e.target.value }, 'name')} />
        </label>
        <div className="seg" role="group" aria-label={tr('種類')}>
          {(['participant', 'actor'] as const).map((k) => (
            <button key={k} className={`btn${node.kind === k ? ' on' : ''}`} aria-pressed={node.kind === k} onClick={() => set({ kind: k })}>
              {KIND_NAME(k)}
            </button>
          ))}
        </div>
        <div className="dim">{tr('参加者の縦線から別の参加者へ矢印をドラッグすると、メッセージを追加できます。同じ参加者の縦線につなぐと、自分へのメッセージになります')}</div>
        <DetailField value={node.detail ?? ''} onChange={(v) => set({ detail: v }, 'detail')} />
        <button className="btn danger" onClick={onDelete}>
          {tr('削除')}
        </button>
      </div>
    </Bubble>
  )
}

export function MessagePanel({ edge, from, to, set, onSwap, onMove, onDelete, onClose }: EdgePanelProps<SequenceMessage>) {
  return (
    <Bubble onClose={onClose}>
      <Header title={tr('メッセージ')} onClose={onClose} />
      <div className="panel-body">
        <div>
          <b>{from}</b> → <b>{to}</b>
        </div>
        <label className="f">
          {tr('内容')}
          <input type="text" value={edge.label} autoFocus placeholder={tr('例: 注文を登録する()')} onChange={(e) => set({ label: e.target.value }, 'label')} />
        </label>
        <div className="seg" role="group" aria-label={tr('種類')}>
          {MESSAGE_KINDS.map((k) => (
            <button key={k} className={`btn${edge.kind === k ? ' on' : ''}`} aria-pressed={edge.kind === k} onClick={() => set({ kind: k })}>
              {MESSAGE_NAME(k)}
            </button>
          ))}
        </div>
        <DetailField value={edge.detail ?? ''} onChange={(v) => set({ detail: v }, 'detail')} />
        <div className="row">
          <button className="btn" onClick={() => onMove(-1)}>
            {tr('上へ')}
          </button>
          <button className="btn" onClick={() => onMove(1)}>
            {tr('下へ')}
          </button>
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
