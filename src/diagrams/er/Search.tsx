import { useMemo, useRef, useState } from 'react'
import { KIND_LABEL } from './model'
import type { Entity, EntityKind } from '../../types'
import { tr } from '../../i18n'
import { SortBar, sortItems, usePickSort } from '../../board/pickSort'

type Item = { type: 'entity'; entity: Entity } | { type: 'create'; kind: EntityKind; name: string }

export function EntitySearch({
  entities,
  placed,
  disabled,
  onPick,
  onCreate,
}: {
  entities: Entity[]
  placed: Set<string>
  disabled: boolean
  onPick: (id: string) => void
  onCreate: (kind: EntityKind, name: string) => void
}) {
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [idx, setIdx] = useState(0)
  const ref = useRef<HTMLInputElement>(null)

  const items = useMemo<Item[]>(() => {
    const k = q.trim().toLowerCase()
    const hit = entities
      .filter((e) => !k || e.logicalName.toLowerCase().includes(k) || e.physicalName.toLowerCase().includes(k))
      .sort((a, b) => (a.physicalName || a.logicalName).localeCompare(b.physicalName || b.logicalName))
      .slice(0, 50)
      .map<Item>((entity) => ({ type: 'entity', entity }))
    const name = q.trim()
    const create: Item[] = name
      ? [
          { type: 'create', kind: 'table', name },
          { type: 'create', kind: 'view', name },
          { type: 'create', kind: 'sequence', name },
        ]
      : []
    return [...hit, ...create]
  }, [entities, q])

  const choose = (it: Item) => {
    if (it.type === 'entity') onPick(it.entity.id)
    else onCreate(it.kind, it.name)
    setQ('')
    setOpen(false)
    ref.current?.blur()
  }

  return (
    <div className="search">
      <input
        ref={ref}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-label={tr('テーブルを検索して図に追加')}
        placeholder={disabled ? tr('図を開いてください') : tr('テーブル/VIEWを検索して図に追加…')}
        disabled={disabled}
        value={q}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        onChange={(e) => {
          setQ(e.target.value)
          setIdx(0)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false)
          setQ('')
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault()
            setIdx((i) => Math.min(i + 1, items.length - 1))
          } else if (e.key === 'ArrowUp') {
            e.preventDefault()
            setIdx((i) => Math.max(i - 1, 0))
          } else if (e.key === 'Enter' && items[idx]) choose(items[idx])
          else if (e.key === 'Escape') {
            setOpen(false)
            ref.current?.blur()
          }
        }}
      />
      {open && !disabled && (
        <ul className="results" role="listbox" onPointerDown={(e) => e.preventDefault()}>
          {items.length === 0 && <li className="none">{tr('テーブルがありません。名前を入力して作成できます')}</li>}
          {items.map((it, i) => {
            return it.type === 'entity' ? (
              <li key={it.entity.id} role="option" aria-selected={i === idx} className={i === idx ? 'on' : ''} onClick={() => choose(it)}>
                <span className={`kind ${it.entity.kind}`}>{KIND_LABEL[it.entity.kind]}</span>
                <b>{it.entity.logicalName || it.entity.physicalName}</b>
                {it.entity.logicalName && it.entity.physicalName && <span className="mono dim">{it.entity.physicalName}</span>}
                {placed.has(it.entity.id) && <span className="placed">{tr('配置済み')}</span>}
              </li>
            ) : (
              <li key={it.kind} role="option" aria-selected={i === idx} className={`create${i === idx ? ' on' : ''}`} onClick={() => choose(it)}>
                <span className={`kind ${it.kind}`}>{KIND_LABEL[it.kind]}</span>
                <b>{tr('「{name}」を新規作成して追加', { name: it.name })}</b>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

// Bubble with a name filter and the full table list; picking one places it on the diagram.
export function TablePicker({
  entities,
  placed,
  usedIn,
  stamps,
  onPick,
  onDelete,
  onClose,
}: {
  entities: Entity[]
  placed: Set<string>
  // Number of ER diagrams that show the table.
  usedIn: (id: string) => number
  stamps?: Record<string, { c: number; u: number }>
  onPick: (id: string) => void
  onDelete: (id: string) => void
  onClose: () => void
}) {
  const [sort, setSort] = usePickSort()
  const [q, setQ] = useState('')
  const [askId, setAskId] = useState<string | null>(null)
  const [idx, setIdx] = useState(0)
  const LIMIT = 100
  const all = useMemo(() => {
    const k = q.trim().toLowerCase()
    return sortItems(
      entities.filter((e) => !k || e.logicalName.toLowerCase().includes(k) || e.physicalName.toLowerCase().includes(k)),
      (e) => ({ name: e.physicalName || e.logicalName, kind: e.kind, created: stamps?.[e.id]?.c, updated: stamps?.[e.id]?.u }),
      sort,
    )
  }, [entities, q, sort, stamps])
  const items = all.slice(0, LIMIT)
  return (
    <div
      className="col-bubble centered picker"
      role="dialog"
      aria-label={tr('テーブルを選ぶ')}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape') onClose()
        else if (e.key === 'ArrowDown') {
          e.preventDefault()
          setIdx((i) => Math.min(i + 1, items.length - 1))
        } else if (e.key === 'ArrowUp') {
          e.preventDefault()
          setIdx((i) => Math.max(i - 1, 0))
        } else if (e.key === 'Enter' && items[idx]) {
          e.preventDefault()
          onPick(items[idx].id)
        }
      }}
    >
      <div className="col-bubble-head">
        <b>{tr('テーブルを選ぶ')}</b>
        <span className="dim">{tr('{a}/{b}件', { a: all.length, b: entities.length })}</span>
        <span className="sp" />
        <button className="btn icon" onClick={onClose} aria-label={tr('閉じる')}>
          ×
        </button>
      </div>
      <input
        type="text"
        autoFocus
        aria-label={tr('テーブル名で絞り込み')}
        placeholder={tr('テーブル名の一部で絞り込み(論理名・物理名)')}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setIdx(0)
        }}
      />
      <SortBar sort={sort} onChange={setSort} has={['name', 'created', 'updated', 'kind']} />
      <ul className="results inline" role="listbox">
        {items.length === 0 && <li className="none">{tr('該当するテーブルがありません')}</li>}
        {items.map((e, i) => (
          <li
            key={e.id}
            role="option"
            aria-selected={i === idx}
            className={i === idx ? 'on' : ''}
            ref={(el) => {
              if (i === idx) el?.scrollIntoView({ block: 'nearest' })
            }}
            onClick={() => onPick(e.id)}
          >
            <span className={`kind ${e.kind}`}>{KIND_LABEL[e.kind]}</span>
            <span className="pick-names">
              <b>{e.logicalName || e.physicalName}</b>
              {e.logicalName && e.physicalName && <span className="mono dim">{e.physicalName}</span>}
            </span>
            {placed.has(e.id) && <span className="placed">{tr('配置済み')}</span>}
            <span className="sp" />
            {askId === e.id ? (
              <span className="row" onClick={(ev) => ev.stopPropagation()}>
                <span className="dim">{tr('{n}個の図から消えます', { n: usedIn(e.id) })}</span>
                <button className="btn" onClick={() => setAskId(null)}>
                  {tr('やめる')}
                </button>
                <button
                  className="btn danger"
                  onClick={() => {
                    onDelete(e.id)
                    setAskId(null)
                  }}
                >
                  {tr('削除する')}
                </button>
              </span>
            ) : (
              <button
                className="btn icon row-del"
                aria-label={tr('{n}を削除', { n: e.logicalName || e.physicalName })}
                title={tr('プロジェクトから削除')}
                onClick={(ev) => {
                  ev.stopPropagation()
                  setAskId(e.id)
                }}
              >
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <path d="M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13" />
                </svg>
              </button>
            )}
          </li>
        ))}
      </ul>
      {all.length > LIMIT && <div className="dim">{tr('先頭{n}件を表示中。名前で絞り込んでください', { n: LIMIT })}</div>}
    </div>
  )
}
