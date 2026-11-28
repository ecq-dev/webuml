import { Bubble, Header, DetailField } from '../../ui'
import { tr } from '../../i18n'
import type { StateNode, StateTransition } from '../../types'
import type { EdgePanelProps, NodePanelProps } from '../../board/GraphBoard'
import { KIND_NAME } from './model'

export function StateNodePanel({ node, set, onDelete, onClose }: NodePanelProps<StateNode>) {
  return (
    <Bubble onClose={onClose}>
      <Header title={KIND_NAME(node.kind)} onClose={onClose} />
      <div className="panel-body">
        {node.kind === 'state' && (
          <>
            <label className="f">
              {tr('名前')}
              <input type="text" value={node.name} autoFocus placeholder={tr('例: 受付中')} onChange={(e) => set({ name: e.target.value }, 'name')} />
            </label>
            <label className="f">
              {tr('内部アクション(1行に1つ)')}
              <textarea className="flow mono" rows={3} value={node.activities} placeholder={'entry / 通知する\ndo / 在庫を確認する\nexit / 記録する'} onChange={(e) => set({ activities: e.target.value }, 'activities')} />
            </label>
            <div className="dim">{tr('選ぶと右下に出るつまみで広げると、中に別の状態を置けます(複合状態)。中に置いた状態は一緒に動きます')}</div>
            {node.w > 0 && (
              <button className="btn" onClick={() => set({ w: 0, h: 0 })}>
                {tr('大きさを自動に戻す')}
              </button>
            )}
          </>
        )}
        {node.kind === 'choice' && <div className="dim">{tr('出る矢印の条件(ガード)で行き先を分けます')}</div>}
        <DetailField value={node.detail ?? ''} onChange={(v) => set({ detail: v }, 'detail')} />
        <button className="btn danger" onClick={onDelete}>
          {tr('削除')}
        </button>
      </div>
    </Bubble>
  )
}

export function TransitionPanel({ edge, from, to, set, onSwap, onDelete, onClose }: EdgePanelProps<StateTransition>) {
  return (
    <Bubble onClose={onClose}>
      <Header title={tr('遷移')} onClose={onClose} />
      <div className="panel-body">
        <div>
          <b>{from}</b> → <b>{to}</b>
        </div>
        <label className="f">
          {tr('イベント(任意)')}
          <input type="text" value={edge.trigger} autoFocus placeholder={tr('例: 承認')} onChange={(e) => set({ trigger: e.target.value }, 'trigger')} />
        </label>
        <label className="f">
          {tr('条件(ガード・任意)')}
          <input type="text" value={edge.guard} placeholder={tr('例: 在庫あり')} onChange={(e) => set({ guard: e.target.value }, 'guard')} />
        </label>
        <label className="f">
          {tr('動作(任意)')}
          <input type="text" value={edge.action} placeholder={tr('例: 発送を依頼する')} onChange={(e) => set({ action: e.target.value }, 'action')} />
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
