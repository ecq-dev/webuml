import { Bubble, Header, DetailField } from '../../ui'
import { tr } from '../../i18n'
import type { CompKind, CompLink, CompLinkType, CompNode } from '../../types'
import type { EdgePanelProps, NodePanelProps } from '../../board/GraphBoard'
import { KIND_NAME, LINK_NAME } from './model'

const KINDS: CompKind[] = ['component', 'interface']
const LINKS: CompLinkType[] = ['provides', 'requires', 'dependency']

export function CompNodePanel({ node, set, onDelete, onClose }: NodePanelProps<CompNode>) {
  return (
    <Bubble onClose={onClose}>
      <Header title={KIND_NAME(node.kind)} onClose={onClose} />
      <div className="panel-body">
        <label className="f">
          {tr('名前')}
          <input type="text" value={node.name} autoFocus placeholder={node.kind === 'interface' ? tr('例: IOrderService') : tr('例: 注文サービス')} onChange={(e) => set({ name: e.target.value }, 'name')} />
        </label>
        <div className="seg" role="group" aria-label={tr('種類')}>
          {KINDS.map((k) => (
            <button key={k} className={`btn${node.kind === k ? ' on' : ''}`} aria-pressed={node.kind === k} onClick={() => set({ kind: k })}>
              {KIND_NAME(k)}
            </button>
          ))}
        </div>
        {node.kind === 'component' && (
          <>
            <label className="f">
              {tr('ステレオタイプ(任意)')}
              <input type="text" value={node.stereotype} placeholder={tr('例: service')} onChange={(e) => set({ stereotype: e.target.value }, 'stereotype')} />
            </label>
            <div className="dim">{tr('選ぶと右下に出るつまみで広げると、中に別のコンポーネントを置けます。中に置いたものは一緒に動きます')}</div>
            {node.w > 0 && (
              <button className="btn" onClick={() => set({ w: 0, h: 0 })}>
                {tr('大きさを自動に戻す')}
              </button>
            )}
          </>
        )}
        <DetailField value={node.detail ?? ''} onChange={(v) => set({ detail: v }, 'detail')} />
        <button className="btn danger" onClick={onDelete}>
          {tr('削除')}
        </button>
      </div>
    </Bubble>
  )
}

export function CompLinkPanel({ edge, from, to, set, onSwap, onDelete, onClose }: EdgePanelProps<CompLink>) {
  const hint: Partial<Record<CompLinkType, string>> = {
    provides: tr('{from} は インターフェース {to} を提供します(玉)', { from, to }),
    requires: tr('{from} は インターフェース {to} を要求します(受け口)', { from, to }),
    dependency: tr('{from} は {to} を利用します', { from, to }),
  }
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
        <div className="dim">{hint[edge.type]}</div>
        <label className="f">
          {tr('ラベル(任意)')}
          <input type="text" value={edge.label} autoFocus onChange={(e) => set({ label: e.target.value }, 'label')} />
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
