import { LINK_LABEL } from './flow'
import { Bubble, Confirm, DetailField, Header } from '../../ui'
import { type Commit } from '../types'
import type { Actor, Boundary, UcLink, UcLinkType, UseCase } from '../../types'
import { tr } from '../../i18n'

export function UseCasePanel({
  useCase: uc,
  linked,
  commit,
  onDefine,
  onRemoveFromDiagram,
  onDelete,
  onClose,
}: {
  useCase: UseCase
  linked: { label: string; name: string }[]
  commit: Commit
  // Opens the definition (the Markdown pane).
  onDefine: () => void
  onRemoveFromDiagram: () => void
  onDelete: () => void
  onClose: () => void
}) {
  const set = (patch: Partial<UseCase>, key?: string) => commit((p) => ({ ...p, useCases: p.useCases.map((u) => (u.id === uc.id ? { ...u, ...patch } : u)) }), key && `uc:${uc.id}:${key}`)
  return (
    <Bubble wide onClose={onClose}>
      <Header title={tr('ユースケース')} onClose={onClose} />
      <div className="panel-body">
        <div className="dim">{tr('編集はすべてのユースケース図に反映されます')}</div>
        <div className="grid-id">
          <label className="f">
            UC-ID
            <input type="text" className="mono" value={uc.code} onChange={(e) => set({ code: e.target.value }, 'code')} />
          </label>
          <label className="f">
            {tr('ユースケース名(〜を〜する)')}
            <input type="text" value={uc.name} placeholder={tr('例: 商品を注文する')} onChange={(e) => set({ name: e.target.value }, 'name')} />
          </label>
        </div>
        <button className="btn primary" onClick={onDefine}>
          {tr('定義を書く(概要・事前条件・フローなど)')}
        </button>
        {linked.length > 0 && (
          <div className="linked">
            {tr('図上の関係:')}
            {linked.map((l, i) => (
              <span key={i}>
                {' '}
                {l.label} → {l.name}
              </span>
            ))}
          </div>
        )}
        <div className="row">
          <button className="btn" onClick={onRemoveFromDiagram}>
            {tr('この図から外す')}
          </button>
          <Confirm label={tr('プロジェクトから削除')} onYes={onDelete} />
        </div>
      </div>
    </Bubble>
  )
}

export function ActorPanel({
  actor,
  usedIn,
  commit,
  onRemoveFromDiagram,
  onDelete,
  onClose,
}: {
  actor: Actor
  usedIn: number
  commit: Commit
  onRemoveFromDiagram: () => void
  onDelete: () => void
  onClose: () => void
}) {
  const set = (patch: Partial<Actor>, key?: string) => commit((p) => ({ ...p, actors: p.actors.map((a) => (a.id === actor.id ? { ...a, ...patch } : a)) }), key && `actor:${actor.id}:${key}`)
  return (
    <Bubble onClose={onClose}>
      <Header title={tr('アクター')} onClose={onClose} />
      <div className="panel-body">
        <div className="dim">{tr('{n}個のユースケース図で使用中。編集はすべての図に反映されます', { n: usedIn })}</div>
        <label className="f">
          {tr('名前')}
          <input type="text" value={actor.name} onChange={(e) => set({ name: e.target.value }, 'name')} />
        </label>
        <div className="seg" role="group" aria-label={tr('種類')}>
          {(
            [
              ['person', tr('人')],
              ['system', tr('外部システム')],
            ] as const
          ).map(([k, l]) => (
            <button key={k} className={`btn${actor.kind === k ? ' on' : ''}`} onClick={() => set({ kind: k })}>
              {l}
            </button>
          ))}
        </div>
        <DetailField value={actor.detail ?? ''} onChange={(v) => set({ detail: v }, 'detail')} />
        <div className="row">
          <button className="btn" onClick={onRemoveFromDiagram}>
            {tr('この図から外す')}
          </button>
          <Confirm label={tr('プロジェクトから削除')} onYes={onDelete} />
        </div>
      </div>
    </Bubble>
  )
}

export function BoundaryPanel({ boundary, commit, onDelete, onClose }: { boundary: Boundary; commit: Commit; onDelete: () => void; onClose: () => void }) {
  return (
    <Bubble onClose={onClose}>
      <Header title={tr('システム境界')} onClose={onClose} />
      <div className="panel-body">
        <label className="f">
          {tr('システム名')}
          <input
            type="text"
            value={boundary.name}
            onChange={(e) =>
              commit(
                (p) => ({
                  ...p,
                  diagrams: p.diagrams.map((d) => (d.type === 'usecase' ? { ...d, boundaries: d.boundaries.map((b) => (b.id === boundary.id ? { ...b, name: e.target.value } : b)) } : d)),
                }),
                `boundary:${boundary.id}`,
              )
            }
          />
        </label>
        <DetailField
          value={boundary.detail ?? ''}
          onChange={(v) =>
            commit(
              (p) => ({ ...p, diagrams: p.diagrams.map((d) => (d.type === 'usecase' ? { ...d, boundaries: d.boundaries.map((b) => (b.id === boundary.id ? { ...b, detail: v } : b)) } : d)) }),
              `boundary:${boundary.id}:detail`,
            )
          }
        />
        <div className="dim">{tr('枠の角をドラッグすると大きさを変えられます。枠の中に置いたユースケースがシステムの範囲になります')}</div>
        <button className="btn danger" onClick={onDelete}>
          {tr('枠を削除')}
        </button>
      </div>
    </Bubble>
  )
}

export function LinkPanel({
  link,
  from,
  to,
  allowed,
  onType,
  onDetail,
  onSwap,
  onDelete,
  onClose,
}: {
  link: UcLink
  from: string
  to: string
  allowed: UcLinkType[]
  onType: (t: UcLinkType) => void
  onDetail: (v: string) => void
  onSwap: () => void
  onDelete: () => void
  onClose: () => void
}) {
  return (
    <Bubble onClose={onClose}>
      <Header title={tr('関係')} onClose={onClose} />
      <div className="panel-body">
        <div>
          <b>{from}</b> → <b>{to}</b>
        </div>
        <div className="seg" role="group" aria-label={tr('関係の種類')}>
          {allowed.map((t) => (
            <button key={t} className={`btn${link.type === t ? ' on' : ''}`} onClick={() => onType(t)}>
              {LINK_LABEL[t]}
            </button>
          ))}
        </div>
        {link.type === 'include' && <div className="dim">{tr('{from} の処理の一部として {to} を必ず実行します', { from, to })}</div>}
        {link.type === 'extend' && <div className="dim">{tr('条件を満たすとき、{from} が {to} の処理を拡張します(矢印は拡張先へ)', { from, to })}</div>}
        {link.type === 'generalization' && <div className="dim">{tr('{from} は {to} の特化(子)です', { from, to })}</div>}
        <DetailField value={link.detail ?? ''} onChange={onDetail} />
        <div className="row">
          {link.type !== 'association' && (
            <button className="btn" onClick={onSwap}>
              {tr('向きを入れ替え')}
            </button>
          )}
          <button className="btn danger" onClick={onDelete}>
            {tr('削除')}
          </button>
        </div>
      </div>
    </Bubble>
  )
}
