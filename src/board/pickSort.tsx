import { useState } from 'react'
import { tr } from '../i18n'

export type SortKey = 'name' | 'created' | 'updated' | 'kind'
export type SortDir = 'asc' | 'desc'
export type Sortable = { name: string; kind?: string; created?: number; updated?: number }

const STORE = 'webuml-pick-sort'
const read = (): { key: SortKey; dir: SortDir } => {
  try {
    const v = JSON.parse(localStorage.getItem(STORE) ?? '{}')
    return { key: ['name', 'created', 'updated', 'kind'].includes(v.key) ? v.key : 'name', dir: v.dir === 'desc' ? 'desc' : 'asc' }
  } catch {
    return { key: 'name', dir: 'asc' }
  }
}

// The order of a list in a search panel (kept for the next time).
export function usePickSort() {
  const [sort, set] = useState(read)
  return [
    sort,
    (next: { key: SortKey; dir: SortDir }) => {
      set(next)
      try {
        localStorage.setItem(STORE, JSON.stringify(next))
      } catch {
        /* the order is simply not remembered */
      }
    },
  ] as const
}

const byName = (a: Sortable, b: Sortable) => a.name.localeCompare(b.name)
// Items without a time (made before it was recorded) count as the oldest; ties fall back to the name.
export function sortItems<T>(items: T[], get: (t: T) => Sortable, { key, dir }: { key: SortKey; dir: SortDir }): T[] {
  const sign = dir === 'asc' ? 1 : -1
  const cmp = (a: Sortable, b: Sortable) => {
    if (key === 'created') return (a.created ?? 0) - (b.created ?? 0)
    if (key === 'updated') return (a.updated ?? 0) - (b.updated ?? 0)
    if (key === 'kind') return (a.kind ?? '').localeCompare(b.kind ?? '')
    return byName(a, b)
  }
  return [...items].sort((x, y) => {
    const a = get(x)
    const b = get(y)
    return sign * cmp(a, b) || byName(a, b)
  })
}

// `has`: which of the keys the items can be ordered by (a list that has no times does not offer them).
export function SortBar({ sort, onChange, has }: { sort: { key: SortKey; dir: SortDir }; onChange: (s: { key: SortKey; dir: SortDir }) => void; has: SortKey[] }) {
  const label: Record<SortKey, string> = { name: tr('名前'), created: tr('作成日時'), updated: tr('更新日時'), kind: tr('種類') }
  return (
    <div className="row pick-sort">
      <span className="dim">{tr('並び順')}</span>
      <select aria-label={tr('並び順')} value={sort.key} onChange={(e) => onChange({ ...sort, key: e.target.value as SortKey })}>
        {has.map((k) => (
          <option key={k} value={k}>
            {label[k]}
          </option>
        ))}
      </select>
      <div className="seg" role="group" aria-label={tr('昇順・降順')}>
        {(['asc', 'desc'] as const).map((d) => (
          <button key={d} className={`btn${sort.dir === d ? ' on' : ''}`} aria-pressed={sort.dir === d} onClick={() => onChange({ ...sort, dir: d })}>
            {d === 'asc' ? tr('昇順') : tr('降順')}
          </button>
        ))}
      </div>
    </div>
  )
}

export const sortKeysOf = (items: Sortable[]): SortKey[] => [
  'name',
  ...(items.some((i) => i.created !== undefined) ? (['created'] as const) : []),
  ...(items.some((i) => i.updated !== undefined) ? (['updated'] as const) : []),
  ...(items.some((i) => i.kind) ? (['kind'] as const) : []),
]
