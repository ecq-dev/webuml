import { Bubble, Confirm, Header, DetailField } from '../../ui'
import { tr } from '../../i18n'
import type { DeployKind, DeployLink, DeployLinkType, DeployNode } from '../../types'
import type { EdgePanelProps, NodePanelProps } from '../../board/GraphBoard'
import { KIND_NAME, LINK_NAME } from './model'

const KINDS: DeployKind[] = ['node', 'device', 'environment', 'database', 'component']
const LINKS: DeployLinkType[] = ['communication', 'dependency']

export function DeployNodePanel({ node, set, onDelete, onClose }: NodePanelProps<DeployNode>) {
  return (
    <Bubble onClose={onClose}>
      <Header title={KIND_NAME(node.kind)} onClose={onClose} />
      <div className="panel-body">
        <label className="f">
          {tr('名前')}
          <input type="text" value={node.name} autoFocus placeholder={tr('例: Webサーバー')} onChange={(e) => set({ name: e.target.value }, 'name')} />
        </label>
        <div className="seg wrap" role="group" aria-label={tr('種類')}>
          {KINDS.map((k) => (
            <button key={k} className={`btn${node.kind === k ? ' on' : ''}`} aria-pressed={node.kind === k} onClick={() => set({ kind: k })}>
              {KIND_NAME(k)}
            </button>
          ))}
        </div>
        <label className="f">
          {tr('ステレオタイプ(任意)')}
          <input type="text" value={node.stereotype} placeholder={tr('例: server')} onChange={(e) => set({ stereotype: e.target.value }, 'stereotype')} />
        </label>
        <label className="f">
          {tr('属性(1行に1つ)')}
          <textarea className="flow mono" rows={3} value={node.attributes} placeholder={'ip: 10.0.0.1\nos: Linux'} onChange={(e) => set({ attributes: e.target.value }, 'attributes')} />
        </label>
        <label className="f">
          {tr('配置する物(1行に1つ)')}
          <textarea className="flow mono" rows={4} value={node.artifacts} placeholder={'app.war\nnginx.conf'} onChange={(e) => set({ artifacts: e.target.value }, 'artifacts')} />
        </label>
        <div className="dim">{tr('選ぶと右下に出るつまみをドラッグして、大きさを変えられます。広げたノードの中に置いたノードは、一緒に動きます')}</div>
        {node.w > 0 && (
          <button className="btn" onClick={() => set({ w: 0, h: 0 })}>
            {tr('大きさを自動に戻す')}
          </button>
        )}
        <DetailField value={node.detail ?? ''} onChange={(v) => set({ detail: v }, 'detail')} />
        <Confirm label={tr('ノードを削除')} onYes={onDelete} />
      </div>
    </Bubble>
  )
}

export function DeployLinkPanel({ edge, from, to, set, onSwap, onDelete, onClose }: EdgePanelProps<DeployLink>) {
  return (
    <Bubble onClose={onClose}>
      <Header title={tr('接続')} onClose={onClose} />
      <div className="panel-body">
        <div>
          <b>{from}</b> → <b>{to}</b>
        </div>
        <div className="seg" role="group" aria-label={tr('接続の種類')}>
          {LINKS.map((t) => (
            <button key={t} className={`btn${edge.type === t ? ' on' : ''}`} aria-pressed={edge.type === t} onClick={() => set({ type: t })}>
              {LINK_NAME(t)}
            </button>
          ))}
        </div>
        <label className="f">
          {tr('プロトコルなど(任意)')}
          <input type="text" value={edge.label} autoFocus placeholder={tr('例: HTTPS')} onChange={(e) => set({ label: e.target.value }, 'label')} />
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
