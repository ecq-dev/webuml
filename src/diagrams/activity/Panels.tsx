import { Bubble, Header, DetailField } from '../../ui'
import { tr } from '../../i18n'
import type { FramePanelProps } from '../../board/GraphBoard'
import type { ActivityFlow, ActivityLane, ActivityNode } from '../../types'
import { KIND_NAME } from './model'

export function NodePanel({ node, set, onDelete, onClose }: { node: ActivityNode; set: (patch: Partial<ActivityNode>, key?: string) => void; onDelete: () => void; onClose: () => void }) {
  return (
    <Bubble onClose={onClose}>
      <Header title={KIND_NAME(node.kind)} onClose={onClose} />
      <div className="panel-body">
        {(node.kind === 'action' || node.kind === 'decision' || node.kind === 'object') && (
          <label className="f">
            {node.kind === 'action' ? tr('処理の内容') : node.kind === 'object' ? tr('名前') : tr('分岐の条件(任意)')}
            <input
              type="text"
              value={node.label}
              autoFocus
              placeholder={node.kind === 'action' ? tr('例: 注文を登録する') : node.kind === 'object' ? tr('例: 注文') : tr('例: 在庫あり?')}
              onChange={(e) => set({ label: e.target.value }, 'label')}
            />
          </label>
        )}
        {node.kind === 'object' && (
          <label className="f">
            {tr('ステレオタイプ(任意)')}
            <input type="text" value={node.stereotype} list="act-stereotypes" placeholder={tr('例: file')} onChange={(e) => set({ stereotype: e.target.value }, 'stereotype')} />
            <datalist id="act-stereotypes">
              {['file', 'datastore', 'document', 'entity', 'signal'].map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </label>
        )}
        {node.kind === 'object' && (
          <label className="f">
            {tr('状態(任意)')}
            <input type="text" value={node.state} placeholder={tr('例: 受付済み')} onChange={(e) => set({ state: e.target.value }, 'state')} />
          </label>
        )}
        {node.kind === 'object' && <div className="dim">{tr('アクションの間で受け渡す物です。アクションと矢印でつなぎます')}</div>}
        {node.kind === 'decision' && <div className="dim">{tr('分岐から出る矢印を選ぶと、条件(ガード)を書けます。複数の流れを1つにまとめる合流にも使います')}</div>}
        {node.kind === 'bar' && (
          <div className="seg" role="group" aria-label={tr('向き')}>
            {(
              [
                [false, tr('横')],
                [true, tr('縦')],
              ] as const
            ).map(([v, l]) => (
              <button key={String(v)} className={`btn${node.vertical === v ? ' on' : ''}`} aria-pressed={node.vertical === v} onClick={() => set({ vertical: v })}>
                {l}
              </button>
            ))}
          </div>
        )}
        {node.kind === 'bar' && <div className="dim">{tr('1つの流れを並行する複数の流れに分け(フォーク)、またすべてが終わるのを待って1つにまとめます(ジョイン)')}</div>}
        <DetailField value={node.detail ?? ''} onChange={(v) => set({ detail: v }, 'detail')} />
        <button className="btn danger" onClick={onDelete}>
          {tr('削除')}
        </button>
      </div>
    </Bubble>
  )
}

export function LanePanel({ frame, set, onDelete, onClose }: FramePanelProps<ActivityLane>) {
  return (
    <Bubble onClose={onClose}>
      <Header title={tr('スイムレーン')} onClose={onClose} />
      <div className="panel-body">
        <label className="f">
          {tr('担当(名前)')}
          <input type="text" value={frame.name} autoFocus placeholder={tr('例: 営業')} onChange={(e) => set({ name: e.target.value }, 'name')} />
        </label>
        <div className="dim">{tr('帯の上端をドラッグすると、中のアクションごと動きます。選ぶと右下に出るつまみで幅と高さを変えられます')}</div>
        <DetailField value={frame.detail ?? ''} onChange={(v) => set({ detail: v }, 'detail')} />
        <button className="btn danger" onClick={onDelete}>
          {tr('削除')}
        </button>
      </div>
    </Bubble>
  )
}

export function FlowPanel({
  flow,
  from,
  to,
  set,
  onSwap,
  onDelete,
  onClose,
}: {
  flow: ActivityFlow
  from: string
  to: string
  set: (patch: Partial<ActivityFlow>, key?: string) => void
  onSwap: () => void
  onDelete: () => void
  onClose: () => void
}) {
  return (
    <Bubble onClose={onClose}>
      <Header title={tr('矢印')} onClose={onClose} />
      <div className="panel-body">
        <div>
          <b>{from}</b> → <b>{to}</b>
        </div>
        <label className="f">
          {tr('条件(ガード)')}
          <input type="text" value={flow.guard} autoFocus placeholder={tr('例: はい')} onChange={(e) => set({ guard: e.target.value }, 'guard')} />
        </label>
        <DetailField value={flow.detail ?? ''} onChange={(v) => set({ detail: v }, 'detail')} />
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
