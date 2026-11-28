import { useMemo, useState } from 'react'
import { newColumn, newForeignKey, resolveParent } from './model'
import { FK_ACTIONS, type Column, type Entity, type FkAction, type ForeignKey } from '../../types'
import { tr } from '../../i18n'

const label = (x: { logicalName: string; physicalName: string }) => x.logicalName || x.physicalName
const NEW = '__new__'

interface Row {
  parentCol: string
  childCol: string
}

// Starting pairs for a parent table: its primary key columns, each matched to a same-named column of the child.
function rowsFor(parent: Entity, child: Entity, columnId?: string): Row[] {
  const keys = parent.columns.filter((c) => c.pk)
  const list = keys.length ? keys : parent.columns.slice(0, 1)
  return list.map((p, i) => ({
    parentCol: p.id,
    childCol: i === 0 && columnId ? columnId : (child.columns.find((c) => c.physicalName.toLowerCase() === p.physicalName.toLowerCase() && c.id !== columnId)?.id ?? NEW),
  }))
}

// Creates or edits a foreign key of `child`: pick the parent table, then pair its columns with columns of the child.
export function FkForm({
  entities,
  child,
  columnId,
  parentId,
  existing,
  onApply,
  onRemove,
  onLineOnly,
}: {
  entities: Entity[]
  child: Entity
  // Child column the key is started from (column menu).
  columnId?: string
  // Parent table when it is already known (a line was drawn to it).
  parentId?: string
  existing?: ForeignKey
  onApply: (fk: ForeignKey, newColumns: Column[]) => void
  onRemove?: () => void
  // Keep a plain line without a key.
  onLineOnly?: () => void
}) {
  const initialParent = existing ? resolveParent(entities, existing) : entities.find((e) => e.id === parentId)
  const [parent, setParent] = useState<Entity | null>(initialParent ?? null)
  const [rows, setRows] = useState<Row[]>(() => {
    if (existing && initialParent) {
      return existing.columns.map((id, i) => ({
        parentCol: existing.ref.columnIds?.[i] ?? initialParent.columns.find((c) => c.physicalName.toLowerCase() === (existing.ref.columns[i] ?? '').toLowerCase())?.id ?? '',
        childCol: id,
      }))
    }
    return initialParent ? rowsFor(initialParent, child, columnId) : []
  })
  const [name, setName] = useState(existing?.name ?? '')
  const [onDelete, setOnDelete] = useState<FkAction>(existing?.onDelete ?? '')
  const [onUpdate, setOnUpdate] = useState<FkAction>(existing?.onUpdate ?? '')
  const [q, setQ] = useState('')
  const list = useMemo(() => {
    const k = q.trim().toLowerCase()
    return entities
      .filter((e) => !k || e.logicalName.toLowerCase().includes(k) || e.physicalName.toLowerCase().includes(k))
      .sort((a, b) => (a.physicalName || a.logicalName).localeCompare(b.physicalName || b.logicalName))
      .slice(0, 100)
  }, [entities, q])

  const pick = (e: Entity) => {
    setParent(e)
    setRows(rowsFor(e, child, columnId))
  }
  const setRow = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, k) => (k === i ? { ...x, ...patch } : x)))
  const used = rows.map((r) => r.childCol).filter((c) => c !== NEW)
  const problem = !parent
    ? ''
    : !rows.length
      ? tr('カラムの組を1つ以上指定してください')
      : rows.some((r) => !r.parentCol)
        ? tr('参照先のカラムを選んでください')
        : new Set(used).size !== used.length
          ? tr('同じカラムを2回使っています')
          : ''

  const apply = () => {
    if (!parent || problem) return
    const fresh: Column[] = []
    const taken = new Set(child.columns.map((c) => c.physicalName.toLowerCase()))
    const childIds = rows.map((r) => {
      if (r.childCol !== NEW) return r.childCol
      const p = parent.columns.find((c) => c.id === r.parentCol)!
      let nm = p.physicalName || 'column'
      if (taken.has(nm.toLowerCase())) nm = `${parent.physicalName}_${nm}`
      for (let i = 2; taken.has(nm.toLowerCase()); i++) nm = `${nm}_${i}`
      taken.add(nm.toLowerCase())
      const col = newColumn({ logicalName: p.logicalName, physicalName: nm, type: p.type, length: p.length })
      fresh.push(col)
      return col.id
    })
    const pcols = rows.map((r) => parent.columns.find((c) => c.id === r.parentCol)!)
    const ref = { entityId: parent.id, schema: parent.schema ?? '', table: parent.physicalName, columns: pcols.map((c) => c.physicalName), columnIds: pcols.map((c) => c.id) }
    onApply(existing ? { ...existing, name: name.trim(), columns: childIds, ref, onDelete, onUpdate } : newForeignKey({ name: name.trim(), columns: childIds, ref, onDelete, onUpdate }), fresh)
  }

  return (
    <>
      {!parent ? (
        <>
          <small>{tr('参照先のテーブルを選ぶ')}</small>
          <input
            type="text"
            autoFocus
            aria-label={tr('テーブル名で絞り込み')}
            placeholder={tr('テーブル名の一部で絞り込み(論理名・物理名)')}
            autoComplete="off"
            spellCheck={false}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <ul className="results inline" role="listbox">
            {list.length === 0 && <li className="none">{tr('該当するテーブルがありません')}</li>}
            {list.map((e) => (
              <li key={e.id} role="option" aria-selected={false} onClick={() => pick(e)}>
                <span className={`kind ${e.kind}`}>{e.kind === 'view' ? 'VIEW' : 'TABLE'}</span>
                <b>{label(e)}</b>
                {e.logicalName && e.physicalName && <span className="mono dim">{e.physicalName}</span>}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <div className="row">
            <button className="btn" onClick={() => (setParent(null), setRows([]))}>
              {tr('← 選び直す')}
            </button>
            <span className="dim">{tr('参照先')}</span>
            <b>{label(parent)}</b>
          </div>
          <small>{tr('カラムの組(このテーブル → 参照先)')}</small>
          <div className="fk-rows">
            {rows.map((r, i) => (
              <div key={i} className="row">
                <select aria-label={tr('このテーブルのカラム')} value={r.childCol} onChange={(e) => setRow(i, { childCol: e.target.value })}>
                  <option value={NEW}>{tr('(新しいカラムを作る)')}</option>
                  {child.columns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {label(c)}
                    </option>
                  ))}
                </select>
                <span className="dim">→</span>
                <select aria-label={tr('参照先のカラム')} value={r.parentCol} onChange={(e) => setRow(i, { parentCol: e.target.value })}>
                  <option value="">{tr('(選択)')}</option>
                  {parent.columns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.pk ? '🔑 ' : ''}
                      {label(c)}
                    </option>
                  ))}
                </select>
                <button className="btn icon" aria-label={tr('この組を外す')} onClick={() => setRows((x) => x.filter((_, k) => k !== i))}>
                  ×
                </button>
              </div>
            ))}
            <button className="btn" onClick={() => setRows((x) => [...x, { parentCol: '', childCol: NEW }])}>
              {tr('＋ 組を追加(複合キー)')}
            </button>
          </div>
          <div className="row">
            <label className="fk-act">
              <small>ON DELETE</small>
              <select value={onDelete} onChange={(e) => setOnDelete(e.target.value as FkAction)}>
                {FK_ACTIONS.map((a) => (
                  <option key={a} value={a}>
                    {a || tr('(指定なし)')}
                  </option>
                ))}
              </select>
            </label>
            <label className="fk-act">
              <small>ON UPDATE</small>
              <select value={onUpdate} onChange={(e) => setOnUpdate(e.target.value as FkAction)}>
                {FK_ACTIONS.map((a) => (
                  <option key={a} value={a}>
                    {a || tr('(指定なし)')}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <input type="text" className="mono" aria-label={tr('制約名')} placeholder={tr('制約名(任意)')} autoComplete="off" spellCheck={false} value={name} onChange={(e) => setName(e.target.value)} />
          {problem && <div className="plugin-error">{problem}</div>}
          <div className="row">
            {existing && onRemove && (
              <button className="btn danger" onClick={onRemove}>
                {tr('FKを解除')}
              </button>
            )}
            {!existing && onLineOnly && (
              <button className="btn" onClick={onLineOnly} title={tr('外部キーを付けず、線だけ引きます')}>
                {tr('線だけ引く')}
              </button>
            )}
            <span className="sp" />
            <button className="btn primary" disabled={!!problem} onClick={apply}>
              {existing ? tr('更新') : tr('FKを設定')}
            </button>
          </div>
        </>
      )}
    </>
  )
}

// The same editor in its own bubble (opened from a table column).
export function FkBubble({ child, onClose, ...rest }: Parameters<typeof FkForm>[0] & { onClose: () => void }) {
  return (
    <div
      className="col-bubble centered picker"
      role="dialog"
      aria-label={tr('外部キーの設定')}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => !e.nativeEvent.isComposing && e.key === 'Escape' && onClose()}
    >
      <div className="col-bubble-head">
        <b>{tr('外部キー(FK)')}</b>
        <span className="dim">{label(child)}</span>
        <span className="sp" />
        <button className="btn icon" onClick={onClose} aria-label={tr('閉じる')}>
          ×
        </button>
      </div>
      <FkForm child={child} {...rest} />
    </div>
  )
}
