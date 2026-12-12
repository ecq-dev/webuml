import { IconBar, type IconItem } from '../../board/IconBar'
import { tr } from '../../i18n'

const ICONS: Record<string, { label: string; path: string }> = {
  editTable: { label: tr('テーブル編集'), path: 'M4 20h4L19 9l-4-4L4 16z M13 7l4 4' },
  addColumn: { label: tr('カラムを追加'), path: 'M3 5h18v14H3z M3 10h18 M12 12.5v5 M9.5 15h5' },
  note: { label: tr('メモを付ける'), path: 'M4 4h16v12H10l-5 4v-4H4z' },
  diagramLink: { label: tr('図間リンク'), path: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1 M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1' },
  duplicate: { label: tr('複製'), path: 'M9 9h11v11H9z M5 15V4h11' },
  swap: { label: tr('向きを入れ替え'), path: 'M7 7h12 M16 4l3 3-3 3 M17 17H5 M8 14l-3 3 3 3' },
  label: { label: tr('リレーションを編集'), path: 'M4 7h16v10H4z M8 12h8' },
  pasteColumn: { label: tr('コピーしたカラムを貼り付け'), path: 'M9 4h6v3H9z M7 5.5H5v15h14v-15h-2 M9 13h6 M12 10v6' },
  pickTable: { label: tr('既存のテーブルを選ぶ'), path: 'M3 4h18v16H3z M3 9h18 M8 14h8 M8 17h5' },
  newTable: { label: tr('テーブルを新規作成'), path: 'M3 4h18v16H3z M3 9h18 M12 12v6 M9 15h6' },
  newSequence: { label: tr('シーケンスを新規作成'), path: 'M4 19V5 M4 19h16 M7 15l4-4 3 3 5-6' },
  pkOnly: { label: tr('PKのみ表示'), path: 'M3 4h18v16H3z M3 9h18 M7 14h10 M8 17.5h.01 M12 17.5h.01 M16 17.5h.01' },
  remove: { label: '', path: '' },
}

export type QuickActions = Partial<
  Record<'editTable' | 'addColumn' | 'pkOnly' | 'note' | 'diagramLink' | 'duplicate' | 'swap' | 'label' | 'pasteColumn' | 'pickTable' | 'newTable' | 'newSequence' | 'remove', () => void>
>

export function QuickBar({
  kind,
  x,
  y,
  actions,
  pkOnly,
  extra,
  paint,
  onClose,
}: {
  kind: 'entity' | 'relation' | 'pane'
  pkOnly?: boolean
  // Icons added by plugins.
  extra?: IconItem[]
  // The object the colour icon colours (none on the empty canvas); a relation is a line.
  paint?: string[]
  x: number
  y: number
  actions: QuickActions
  onClose: () => void
}) {
  const removeLabel = kind === 'entity' ? tr('この図から外す') : tr('関連を削除')
  // The same bar as every other kind's (icons with their names, the colour and detail icons added); only the items are the ER diagram's own.
  const items: IconItem[] = [
    ...Object.entries(actions).map(([k, fn]) => ({
      key: k,
      label: k === 'remove' ? removeLabel : k === 'pkOnly' && pkOnly ? tr('全カラムを表示') : ICONS[k].label,
      path: k === 'remove' ? (kind === 'entity' ? 'M12 3a9 9 0 100 18 9 9 0 000-18z M8 12h8' : 'M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13') : ICONS[k].path,
      onClick: fn as () => void,
    })),
    ...(extra ?? []),
  ]
  return <IconBar x={x} y={y} items={items} paint={paint} noColor line={kind === 'relation'} onClose={onClose} />
}
