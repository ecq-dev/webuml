import { useState } from 'react'
import { FkForm } from './FkBubble'
import { END_KINDS, endKinds } from './model'
import type { Column, EndKind, Entity, ForeignKey, Relation } from '../../types'
import { tr } from '../../i18n'
import { DetailField } from '../../ui'

// Common shapes, written "from側 対 to側".
const PRESETS: { label: string; from: EndKind; to: EndKind }[] = [
  { label: tr('1対1'), from: 'one', to: 'one' },
  { label: tr('1対N'), from: 'one', to: 'many' },
  { label: tr('N対1'), from: 'many', to: 'one' },
  { label: tr('N対N'), from: 'many', to: 'many' },
]
const isOne = (k: EndKind) => k === 'one' || k === 'zero-one'

// Edits one relation line. "関係" is a plain relation between two tables (no database constraint);
// "FKキー" is a foreign key, with the column pairs, ON DELETE / ON UPDATE and so on.
export function RelationBubble({
  entities,
  relation,
  from,
  to,
  fk,
  onLabel,
  onDetail,
  onEnds,
  onApplyKey,
  onToRelation,
  onClose,
}: {
  entities: Entity[]
  relation: Relation
  from: string
  to: string
  // The key this line draws, when it is one.
  fk?: { child: Entity; key: ForeignKey }
  onLabel: (label: string) => void
  onDetail: (detail: string) => void
  // Sets what each end of the line allows.
  onEnds: (from: EndKind, to: EndKind) => void
  onApplyKey: (childId: string, key: ForeignKey, fresh: Column[]) => void
  // Drops the key but keeps the line as a plain relation.
  onToRelation: () => void
  onClose: () => void
}) {
  const [mode, setMode] = useState<'relation' | 'fk'>(fk ? 'fk' : 'relation')
  const child = fk?.child ?? entities.find((e) => e.id === relation.to)
  const pick = (m: 'relation' | 'fk') => {
    if (m === mode) return
    if (m === 'relation' && fk) onToRelation()
    setMode(m)
  }
  return (
    <div
      className="col-bubble centered picker"
      role="dialog"
      aria-label={tr('リレーションの編集')}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(ev) => {
        if (
          ev.key === 'Escape' ||
          (ev.key === 'Enter' && !ev.nativeEvent.isComposing && (ev.target as HTMLElement).tagName === 'INPUT' && (ev.target as HTMLInputElement).getAttribute('aria-label') === tr('ラベル'))
        ) {
          ev.preventDefault()
          onClose()
        }
      }}
    >
      <div className="col-bubble-head">
        <b>{tr('リレーションの編集')}</b>
        <span className="sp" />
        <button className="btn icon" onClick={onClose} aria-label={tr('閉じる')}>
          ×
        </button>
      </div>
      <div className="mono dim">
        {from} → {to}
      </div>
      <div className="seg" role="group" aria-label={tr('種類')}>
        <button className={`btn${mode === 'relation' ? ' on' : ''}`} aria-pressed={mode === 'relation'} onClick={() => pick('relation')}>
          {tr('関係')}
        </button>
        <button className={`btn${mode === 'fk' ? ' on' : ''}`} aria-pressed={mode === 'fk'} onClick={() => pick('fk')}>
          {tr('FKキー')}
        </button>
      </div>
      <input type="text" autoFocus={mode === 'relation'} aria-label={tr('ラベル')} placeholder={tr('ラベル (任意)')} value={relation.label} onChange={(ev) => onLabel(ev.target.value)} />
      <DetailField value={relation.detail ?? ''} onChange={onDetail} />
      {mode === 'relation' ? (
        <>
          <small>{tr('関係')}</small>
          <div className="seg" role="group" aria-label={tr('関係')}>
            {PRESETS.map((p) => {
              const k = endKinds(relation)
              const on = isOne(k.from) === isOne(p.from) && isOne(k.to) === isOne(p.to)
              return (
                <button key={p.label} className={`btn${on ? ' on' : ''}`} aria-pressed={on} onClick={() => onEnds(p.from, p.to)}>
                  {p.label}
                </button>
              )
            })}
          </div>
          {(['from', 'to'] as const).map((end) => (
            <div key={end} className="f">
              <small>{tr('{name} 側の多重度', { name: end === 'from' ? from : to })}</small>
              <div className="seg" role="group" aria-label={tr('{n} 側の多重度', { n: end === 'from' ? from : to })}>
                {END_KINDS.map((k) => (
                  <button
                    key={k.kind}
                    className={`btn${endKinds(relation)[end] === k.kind ? ' on' : ''}`}
                    title={k.hint}
                    aria-pressed={endKinds(relation)[end] === k.kind}
                    onClick={() => onEnds(end === 'from' ? k.kind : endKinds(relation).from, end === 'to' ? k.kind : endKinds(relation).to)}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div className="dim">{tr('データベースの外部キー制約は作りません。カラムの対応を持たせたいときは「FKキー」を選びます。')}</div>
        </>
      ) : child ? (
        <FkForm
          key={fk?.key.id ?? 'new'}
          entities={entities}
          child={child}
          parentId={fk ? undefined : relation.from}
          existing={fk?.key}
          onApply={(key, fresh) => onApplyKey(child.id, key, fresh)}
          onRemove={onToRelation}
        />
      ) : null}
    </div>
  )
}
