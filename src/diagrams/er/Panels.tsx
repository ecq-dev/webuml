import { useState } from 'react'
import { EMPTY_SEQUENCE, LENGTH_TYPES, nextvalOf, sequenceOfDefault, TYPE_GROUPS } from './model'
import { uid } from '../../util'
import type { Column, Entity, SequenceOptions, TableIndex } from '../../types'
import type { Commit } from '../types'
import { Confirm } from '../../ui'
import { tr } from '../../i18n'

export function ColumnBubble({
  entity,
  sequences,
  columnId,
  x,
  y,
  bounds,
  commit,
  onDelete,
  onAddColumn,
  onCopyColumn,
  prevId,
  nextId,
  onNavigate,
  onClose,
}: {
  entity: Entity
  sequences: Entity[]
  columnId: string
  x: number
  y: number
  bounds: { w: number; h: number }
  commit: Commit
  onDelete: () => void
  onAddColumn: () => void
  onCopyColumn: () => void
  // Neighbouring rows (as shown on the table) so the bubble can walk through the columns.
  prevId: string | null
  nextId: string | null
  onNavigate: (columnId: string) => void
  onClose: () => void
}) {
  const index = entity.columns.findIndex((c) => c.id === columnId)
  const c = entity.columns[index]
  if (!c) return null
  const edit = (patch: Partial<Column>, key?: string) =>
    commit(
      (p) => ({ ...p, entities: p.entities.map((e) => (e.id === entity.id ? { ...e, columns: e.columns.map((k) => (k.id === columnId ? { ...k, ...patch } : k)) } : e)) }),
      key && `col:${columnId}:${key}`,
    )
  const move = (to: number) =>
    commit((p) => ({
      ...p,
      entities: p.entities.map((e) => {
        if (e.id !== entity.id || to < 0 || to >= e.columns.length) return e
        const cols = [...e.columns]
        cols.splice(to, 0, cols.splice(index, 1)[0])
        return { ...e, columns: cols }
      }),
    }))
  return (
    <div
      className="col-bubble"
      role="dialog"
      aria-label={tr('カラムの編集')}
      onKeyDown={(ev) => {
        if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey) && !ev.nativeEvent.isComposing) {
          ev.preventDefault()
          if (entity.kind !== 'sequence') onAddColumn()
          return
        }
        // Enter closes the bubble; Enter that confirms IME text or presses a button must not.
        if (ev.key === 'Enter' && !ev.nativeEvent.isComposing && (ev.target as HTMLElement).tagName !== 'BUTTON') {
          ev.preventDefault()
          onClose()
        }
      }}
      style={{ left: Math.max(8, Math.min(x, bounds.w - 332)), top: Math.max(8, Math.min(y, bounds.h - 400)) }}
    >
      <div className="col-bubble-head">
        <div className="col-bubble-title">
          <b>{tr('カラムの編集')}</b>
          <span className="dim">
            {entity.logicalName || entity.physicalName} · {index + 1}/{entity.columns.length}
          </span>
        </div>
        <span className="sp" />
        <button className="btn icon" disabled={!prevId} onClick={() => prevId && onNavigate(prevId)} aria-label={tr('前のカラムを編集')} title={tr('前のカラムを編集')}>
          <svg viewBox="0 0 24 24" className="nav-ico" aria-hidden="true">
            <path d="M6 15l6-6 6 6" />
          </svg>
        </button>
        <button className="btn icon" disabled={!nextId} onClick={() => nextId && onNavigate(nextId)} aria-label={tr('次のカラムを編集')} title={tr('次のカラムを編集')}>
          <svg viewBox="0 0 24 24" className="nav-ico" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        <button className="btn icon" onClick={onClose} aria-label={tr('閉じる')}>
          ×
        </button>
      </div>
      <label className="f">
        {tr('論理名')}
        <input type="text" autoFocus aria-label={tr('論理名')} value={c.logicalName} onChange={(ev) => edit({ logicalName: ev.target.value }, 'ln')} />
      </label>
      <label className="f">
        {tr('物理名')}
        <input
          type="text"
          className="mono"
          aria-label={tr('物理名')}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          value={c.physicalName}
          onChange={(ev) => edit({ physicalName: ev.target.value }, 'pn')}
        />
      </label>
      <div className="type-row">
        <select
          className="mono"
          aria-label={tr('型')}
          value={c.type}
          onChange={(ev) => {
            const t = ev.target.value
            const rule = LENGTH_TYPES[t]
            // Keep a length the user already typed when moving between length types.
            edit({ type: t, length: rule ? (LENGTH_TYPES[c.type] && c.length ? c.length : rule.initial) : '' })
          }}
        >
          {!TYPE_GROUPS.some((g) => g.types.includes(c.type)) && <option value={c.type}>{c.type || tr('(未設定)')}</option>}
          {TYPE_GROUPS.map((g) => (
            <optgroup key={g.label} label={g.label}>
              {g.types.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <input
          type="text"
          className="mono"
          inputMode="numeric"
          aria-label={tr('桁数')}
          placeholder={LENGTH_TYPES[c.type]?.hint ?? tr('桁数なし')}
          disabled={!LENGTH_TYPES[c.type]}
          value={c.length}
          onChange={(ev) => edit({ length: ev.target.value.replace(/[^\d,]/g, '') }, 'len')}
        />
      </div>
      <input
        type="text"
        className="mono"
        placeholder={tr("デフォルト値(例: 0 / 'abc' / CURRENT_TIMESTAMP)")}
        aria-label={tr('デフォルト値')}
        autoComplete="off"
        spellCheck={false}
        value={c.default ?? ''}
        onChange={(ev) => edit({ default: ev.target.value || undefined }, 'def')}
      />
      {sequences.length > 0 && (
        <select
          aria-label={tr('シーケンスを使う')}
          value={sequenceOfDefault(sequences, c.default)?.id ?? ''}
          onChange={(ev) => {
            const q = sequences.find((x) => x.id === ev.target.value)
            edit(q ? { default: nextvalOf(q), identity: false } : { default: undefined })
          }}
        >
          <option value="">{tr('シーケンスを使わない')}</option>
          {sequences.map((q) => (
            <option key={q.id} value={q.id}>
              {tr('シーケンス')}: {(q.schema ? `${q.schema}.` : '') + q.physicalName}
            </option>
          ))}
        </select>
      )}
      <input
        type="text"
        className="mono"
        placeholder={tr('CHECK条件(例: age >= 0)')}
        aria-label={tr('CHECK条件')}
        autoComplete="off"
        spellCheck={false}
        value={c.check ?? ''}
        onChange={(ev) => edit({ check: ev.target.value || undefined }, 'chk')}
      />
      <input type="text" placeholder={tr('コメント')} aria-label={tr('コメント')} value={c.comment} onChange={(ev) => edit({ comment: ev.target.value }, 'cm')} />
      <div className="flags">
        {(
          [
            ['pk', 'PK'],
            ['fk', 'FK'],
            ['notNull', 'NOT NULL'],
            ['unique', 'UNIQUE'],
            ['identity', tr('自動採番')],
          ] as const
        ).map(([k, l]) => (
          <label className="chk" key={k}>
            <input type="checkbox" checked={!!c[k]} onChange={(ev) => edit({ [k]: ev.target.checked })} />
            {l}
          </label>
        ))}
      </div>
      <div className="row">
        <button className="btn icon" onClick={() => move(index - 1)} disabled={index === 0} aria-label={tr('上へ移動')} title={tr('上へ移動')}>
          ↑
        </button>
        <button className="btn icon" onClick={() => move(index + 1)} disabled={index === entity.columns.length - 1} aria-label={tr('下へ移動')} title={tr('下へ移動')}>
          ↓
        </button>
        <button className="btn" onClick={onCopyColumn} title={tr('カラムをコピー(別のテーブルに貼り付けできます)')}>
          {tr('コピー')}
        </button>
        <span className="sp" />
        <button className="btn danger" onClick={onDelete}>
          {tr('カラムを削除')}
        </button>
      </div>
    </div>
  )
}

const SEQ_NUMS = [
  ['start', tr('開始値')],
  ['increment', tr('増分')],
  ['min', tr('最小値')],
  ['max', tr('最大値')],
  ['cache', tr('キャッシュ')],
] as const

// Options of a sequence entity: type, numbers, CYCLE and the column that owns it.
function SequenceForm({ entity, entities, edit }: { entity: Entity; entities: Entity[]; edit: (fn: (e: Entity) => Entity, key?: string) => void }) {
  const o = entity.sequence ?? EMPTY_SEQUENCE
  const set = (patch: Partial<SequenceOptions>, key?: string) => edit((e) => ({ ...e, sequence: { ...(e.sequence ?? EMPTY_SEQUENCE), ...patch } }), key)
  const owner = o.ownedBy ? `${o.ownedBy.schema}\t${o.ownedBy.table}\t${o.ownedBy.column}` : ''
  const columns = entities
    .filter((e) => e.kind === 'table')
    .flatMap((e) => e.columns.map((c) => ({ key: `${e.schema ?? ''}\t${e.physicalName}\t${c.physicalName}`, text: `${e.physicalName}.${c.physicalName}` })))
  return (
    <>
      <div className="seq-nums">
        <label className="f">
          {tr('型')}
          <select value={o.type} onChange={(ev) => set({ type: ev.target.value })}>
            {['', 'smallint', 'integer', 'bigint'].map((t) => (
              <option key={t} value={t}>
                {t || tr('既定')}
              </option>
            ))}
          </select>
        </label>
        {SEQ_NUMS.map(([k, l]) => (
          <label className="f" key={k}>
            {l}
            <input type="text" className="mono" inputMode="numeric" placeholder={tr('既定')} value={o[k]} onChange={(ev) => set({ [k]: ev.target.value.replace(/[^\d-]/g, '') }, k)} />
          </label>
        ))}
      </div>
      <label className="chk">
        <input type="checkbox" checked={o.cycle} onChange={(ev) => set({ cycle: ev.target.checked })} />
        {tr('最大値で先頭に戻る(CYCLE)')}
      </label>
      <label className="f">
        {tr('所有カラム(OWNED BY)')}
        <select
          value={owner}
          onChange={(ev) => {
            const [schema, table, column] = ev.target.value.split('\t')
            set({ ownedBy: ev.target.value ? { schema, table, column } : undefined })
          }}
        >
          <option value="">{tr('なし')}</option>
          {columns.map((c) => (
            <option key={c.key} value={c.key}>
              {c.text}
            </option>
          ))}
        </select>
      </label>
    </>
  )
}

export function TableBubble({
  entity,
  entities,
  usedIn,
  commit,
  onAddColumn,
  onDelete,
  onClose,
}: {
  entity: Entity
  entities: Entity[]
  usedIn: number
  commit: Commit
  onAddColumn: () => void
  onDelete: () => void
  onClose: () => void
}) {
  const [ixEdit, setIxEdit] = useState<string | null>(null)
  const edit = (fn: (e: Entity) => Entity, key?: string) => commit((p) => ({ ...p, entities: p.entities.map((e) => (e.id === entity.id ? fn(e) : e)) }), key && `tb:${entity.id}:${key}`)
  return (
    <>
      <div
        className="col-bubble centered"
        role="dialog"
        aria-label={entity.kind === 'sequence' ? tr('シーケンスの編集') : tr('テーブルの編集')}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey) && !ev.nativeEvent.isComposing) {
            ev.preventDefault()
            onAddColumn()
            return
          }
          // Enter closes the bubble; Enter that confirms IME text or presses a button must not.
          if (ev.key === 'Enter' && !ev.nativeEvent.isComposing && (ev.target as HTMLElement).tagName !== 'BUTTON' && (ev.target as HTMLElement).tagName !== 'TEXTAREA') {
            ev.preventDefault()
            onClose()
          }
        }}
      >
        <div className="col-bubble-head">
          <b>{entity.kind === 'sequence' ? tr('シーケンスの編集') : tr('テーブルの編集')}</b>
          <span className="sp" />
          <button className="btn icon" onClick={onClose} aria-label={tr('閉じる')}>
            ×
          </button>
        </div>
        <label className="f">
          {tr('論理名')}
          <input type="text" autoFocus aria-label={tr('論理名')} value={entity.logicalName} onChange={(ev) => edit((e) => ({ ...e, logicalName: ev.target.value }), 'ln')} />
        </label>
        <label className="f">
          {tr('物理名')}
          <input
            type="text"
            className="mono"
            aria-label={tr('物理名')}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            value={entity.physicalName}
            onChange={(ev) => edit((e) => ({ ...e, physicalName: ev.target.value }), 'pn')}
          />
        </label>
        <div className="seg" role="group" aria-label={tr('種類')}>
          {(
            [
              ['table', 'TABLE'],
              ['view', 'VIEW'],
              ['sequence', 'SEQ'],
            ] as const
          ).map(([k, l]) => (
            // Columns, keys and indexes stay in the data when a table becomes a sequence, so switching back loses nothing.
            <button
              key={k}
              className={`btn${entity.kind === k ? ' on' : ''}`}
              onClick={() => edit((e) => ({ ...e, kind: k, ...(k === 'sequence' && !e.sequence ? { sequence: { ...EMPTY_SEQUENCE } } : {}) }))}
            >
              {l}
            </button>
          ))}
        </div>
        {entity.kind === 'sequence' && <SequenceForm entity={entity} entities={entities} edit={edit} />}
        {entity.kind === 'table' && (
          <div className="f">
            {tr('インデックス')}
            {(entity.indexes ?? []).map((ix) => (
              <button key={ix.id} className="ix-line" onClick={() => setIxEdit(ix.id)} title={tr('編集')}>
                <b className="mono">{ix.name || tr('(名前は自動)')}</b>
                {ix.unique && <i className="badge uq">UQ</i>}
                <span className="mono dim">{ix.columns.map((id) => entity.columns.find((c) => c.id === id)?.physicalName || '?').join(', ') || tr('(カラム未選択)')}</span>
              </button>
            ))}
            <button
              className="btn"
              onClick={() => {
                const id = uid()
                edit((e) => ({ ...e, indexes: [...(e.indexes ?? []), { id, name: '', unique: false, columns: [] }] }))
                setIxEdit(id)
              }}
            >
              {tr('＋ インデックスを追加')}
            </button>
          </div>
        )}
        <label className="f">
          {tr('コメント')}
          <textarea rows={2} value={entity.comment} onChange={(ev) => edit((e) => ({ ...e, comment: ev.target.value }), 'cm')} />
        </label>
        <div className="dim">{tr('{n}個のER図で使用中。編集はすべての図に反映されます', { n: usedIn })}</div>
        <Confirm label={tr('プロジェクトから削除')} onYes={onDelete} />
      </div>
      {ixEdit && entity.indexes?.some((x) => x.id === ixEdit) && (
        <IndexBubble
          entity={entity}
          index={entity.indexes.find((x) => x.id === ixEdit)!}
          onChange={(fn, key) => edit((e) => ({ ...e, indexes: (e.indexes ?? []).map((x) => (x.id === ixEdit ? fn(x) : x)) }), key)}
          onDelete={() => (edit((e) => ({ ...e, indexes: (e.indexes ?? []).filter((x) => x.id !== ixEdit) })), setIxEdit(null))}
          onClose={() => {
            // An index without columns means nothing; drop it when the editor is closed.
            if (!entity.indexes?.find((x) => x.id === ixEdit)?.columns.length) edit((e) => ({ ...e, indexes: (e.indexes ?? []).filter((x) => x.id !== ixEdit) }))
            setIxEdit(null)
          }}
        />
      )}
    </>
  )
}

// Creates / edits one index of a table in its own bubble: name, UNIQUE, and the columns (in the order they are picked).
function IndexBubble({
  entity,
  index,
  onChange,
  onDelete,
  onClose,
}: {
  entity: Entity
  index: TableIndex
  onChange: (fn: (x: TableIndex) => TableIndex, key?: string) => void
  onDelete: () => void
  onClose: () => void
}) {
  return (
    <div
      className="col-bubble centered ix-bubble"
      role="dialog"
      aria-label={tr('インデックスの編集')}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(ev) => {
        if (ev.key === 'Escape' || (ev.key === 'Enter' && !ev.nativeEvent.isComposing && (ev.target as HTMLElement).tagName !== 'BUTTON')) {
          ev.preventDefault()
          ev.stopPropagation()
          onClose()
        }
      }}
    >
      <div className="col-bubble-head">
        <b>{tr('インデックス')}</b>
        <span className="dim">{entity.logicalName || entity.physicalName}</span>
        <span className="sp" />
        <button className="btn icon" onClick={onClose} aria-label={tr('閉じる')}>
          ×
        </button>
      </div>
      <input
        type="text"
        className="mono"
        autoFocus
        aria-label={tr('インデックス名')}
        placeholder={tr('名前(空なら自動)')}
        autoComplete="off"
        spellCheck={false}
        value={index.name}
        onChange={(ev) => onChange((x) => ({ ...x, name: ev.target.value }), `ix:${index.id}`)}
      />
      <label className="chk">
        <input type="checkbox" checked={index.unique} onChange={(ev) => onChange((x) => ({ ...x, unique: ev.target.checked }))} />
        UNIQUE
      </label>
      <small>{tr('カラム(押した順に並びます)')}</small>
      <div className="ix-cols">
        {entity.columns.map((c) => {
          const at = index.columns.indexOf(c.id)
          return (
            <button
              key={c.id}
              className={`btn${at >= 0 ? ' on' : ''}`}
              aria-pressed={at >= 0}
              onClick={() => onChange((x) => ({ ...x, columns: at >= 0 ? x.columns.filter((i) => i !== c.id) : [...x.columns, c.id] }))}
            >
              {at >= 0 ? `${at + 1}. ` : ''}
              {c.physicalName || c.logicalName}
            </button>
          )
        })}
      </div>
      <div className="row">
        <button className="btn danger" onClick={onDelete}>
          {tr('削除')}
        </button>
        <span className="sp" />
        <button className="btn primary" onClick={onClose}>
          {tr('閉じる')}
        </button>
      </div>
    </div>
  )
}
