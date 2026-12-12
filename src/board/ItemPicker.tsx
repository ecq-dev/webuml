import { useMemo, useState } from 'react'
import { FIND_ICON, ToolIcon } from '../Tools'
import { tr } from '../i18n'
import { SortBar, sortItems, sortKeysOf, usePickSort } from './pickSort'

// The magnifier at the top right of a diagram, under the add icon: opens the list of what already exists, to place on it (Shift+Space does the same).
export function FindButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button className="stage-find btn icon" onClick={onClick} aria-label={label} title={`${label} (F4 / Shift+Space)`}>
      <ToolIcon path={FIND_ICON} />
    </button>
  )
}

export type PickItem = { id: string; name: string; sub?: string; tag?: string; note?: string; kind?: string; created?: number; updated?: number }

// A list with a name filter; the arrow keys and Enter choose, Escape closes.
// With `onDelete`, each row has a trash icon that removes the item from the whole project (after asking; `usedIn` says how many diagrams lose it).
export function ItemPicker({
  title,
  items,
  onPick,
  onDelete,
  usedIn,
  onClose,
}: {
  title: string
  items: PickItem[]
  onPick: (id: string) => void
  onDelete?: (id: string) => void
  usedIn?: (id: string) => number
  onClose: () => void
}) {
  const [askId, setAskId] = useState<string | null>(null)
  const [sort, setSort] = usePickSort()
  const keys = useMemo(() => sortKeysOf(items.map((i) => ({ ...i, kind: i.kind ?? i.tag }))), [items])
  const [q, setQ] = useState('')
  const [idx, setIdx] = useState(0)
  const LIMIT = 100
  const all = useMemo(() => {
    const k = q.trim().toLowerCase()
    return sortItems(
      items.filter((i) => !k || i.name.toLowerCase().includes(k) || (i.sub ?? '').toLowerCase().includes(k)),
      (i) => ({ name: i.name, kind: i.kind ?? i.tag, created: i.created, updated: i.updated }),
      keys.includes(sort.key) ? sort : { ...sort, key: 'name' },
    )
  }, [items, q, sort, keys])
  const shown = all.slice(0, LIMIT)
  return (
    <div
      className="col-bubble centered picker"
      role="dialog"
      aria-label={title}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Escape') onClose()
        else if (e.key === 'ArrowDown') {
          e.preventDefault()
          setIdx((i) => Math.min(i + 1, shown.length - 1))
        } else if (e.key === 'ArrowUp') {
          e.preventDefault()
          setIdx((i) => Math.max(i - 1, 0))
        } else if (e.key === 'Enter' && shown[idx]) {
          e.preventDefault()
          onPick(shown[idx].id)
        }
      }}
    >
      <div className="col-bubble-head">
        <b>{title}</b>
        <span className="dim">{tr('{a}/{b}件', { a: all.length, b: items.length })}</span>
        <span className="sp" />
        <button className="btn icon" onClick={onClose} aria-label={tr('閉じる')}>
          ×
        </button>
      </div>
      <input
        type="text"
        autoFocus
        aria-label={tr('名前で絞り込み')}
        placeholder={tr('名前の一部で絞り込み')}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setIdx(0)
        }}
      />
      {keys.length > 1 && <SortBar sort={keys.includes(sort.key) ? sort : { ...sort, key: 'name' }} onChange={setSort} has={keys} />}
      <ul className="results inline" role="listbox">
        {shown.length === 0 && <li className="none">{tr('該当するものがありません')}</li>}
        {shown.map((it, i) => (
          <li
            key={it.id}
            role="option"
            aria-selected={i === idx}
            className={i === idx ? 'on' : ''}
            ref={(el) => {
              if (i === idx) el?.scrollIntoView({ block: 'nearest' })
            }}
            onClick={() => onPick(it.id)}
          >
            {it.tag && <span className="kind">{it.tag}</span>}
            <span className="pick-names">
              <b>{it.name}</b>
              {it.sub && <span className="mono dim">{it.sub}</span>}
            </span>
            {it.note && <span className="placed">{it.note}</span>}
            {onDelete && <span className="sp" />}
            {onDelete &&
              (askId === it.id ? (
                <span className="row" onClick={(ev) => ev.stopPropagation()}>
                  {usedIn && <span className="dim">{tr('{n}個の図から消えます', { n: usedIn(it.id) })}</span>}
                  <button className="btn" onClick={() => setAskId(null)}>
                    {tr('やめる')}
                  </button>
                  <button
                    className="btn danger"
                    onClick={() => {
                      onDelete(it.id)
                      setAskId(null)
                    }}
                  >
                    {tr('削除する')}
                  </button>
                </span>
              ) : (
                <button
                  className="btn icon row-del"
                  aria-label={tr('{n}を削除', { n: it.name })}
                  title={tr('プロジェクトから削除')}
                  onClick={(ev) => {
                    ev.stopPropagation()
                    setAskId(it.id)
                  }}
                >
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <path d="M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13" />
                  </svg>
                </button>
              ))}
          </li>
        ))}
      </ul>
      {all.length > LIMIT && <div className="dim">{tr('先頭{n}件を表示中。名前で絞り込んでください', { n: LIMIT })}</div>}
    </div>
  )
}

// Above the magnifier: the icons that add something new to the diagram (what a double click on an empty spot shows).
export function AddButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="stage-find add btn icon" onClick={onClick} aria-label={tr('新規追加')} title={tr('新規追加(空いている所のダブルクリックと同じ)')}>
      <ToolIcon path="M12 5v14 M5 12h14" />
    </button>
  )
}

// The words in the middle of an empty diagram. `pick`: the diagram has existing things to choose from (Shift+Space).
export const emptyHint = (pick: boolean) => (pick ? tr('ダブルタップ(マウスはダブルクリック)で新規追加、Shift+Spaceで選択して追加') : tr('ダブルタップ(マウスはダブルクリック)で新規追加'))
