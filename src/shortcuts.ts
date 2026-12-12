import { tr } from './i18n'

// The keys of the app, in one place: the app reads them here to know which key does what, and the help panel (F1) is made from them,
// so a key that is added here is in the help at once.
//
// To add a key that works anywhere (a function key, a Ctrl combination):
//   1. add an entry to SHORTCUTS with an `id`, a `label` and its `keys`;
//   2. give App a handler for that `id` (`handlers` in App.tsx's key effect). It may return false to leave the key alone (nothing to do now).
// An entry without a handler only shows in the help: the keys a board handles itself (Tab, Enter, the number keys ...).

export type KeyGroup = 'global' | 'diagram' | 'object'

export interface KeySpec {
  // `KeyboardEvent.key` (`F3`, `Enter`, `n`); a space is `Space`.
  key: string
  // Ctrl (not Cmd), Shift and Alt must be exactly as given.
  ctrl?: boolean
  shift?: boolean
  alt?: boolean
}

export interface Shortcut {
  id: string
  label: () => string
  group: KeyGroup
  // Every way of pressing it (the first is shown first). A string is for the help only: keys a board handles itself.
  keys: (KeySpec | string)[]
  // What the help shows instead of `keys` (when several ways of pressing are one key to the reader: + is Shift+= on some keyboards).
  show?: string[]
  // Also works while typing in a field (the function keys do; most others leave the keys to the text).
  typing?: boolean
}

export const SHORTCUTS: Shortcut[] = [
  { id: 'help', label: () => tr('ヘルプ(キーの一覧)を開く'), group: 'global', keys: [{ key: 'F1' }], typing: true },
  { id: 'diagrams', label: () => tr('図の一覧を開く(もう一度で閉じる)'), group: 'global', keys: [{ key: 'F7' }, { key: 'Space', ctrl: true }], typing: true },
  { id: 'branches', label: () => tr('ブランチのパネルを開く(サーバーに保存したプロジェクト。もう一度で閉じる)'), group: 'global', keys: [{ key: 'F6' }], typing: true },
  { id: 'ai', label: () => tr('AIと設計のパネルを開く(もう一度で閉じる)'), group: 'global', keys: [{ key: 'F5' }], typing: true },
  { id: 'newDiagram', label: () => tr('新しい図を作る'), group: 'global', keys: [{ key: 'n', ctrl: true }], typing: true },
  { id: 'export', label: () => tr('書き出し'), group: 'global', keys: [{ key: 'd', ctrl: true }], typing: true },
  { id: 'openFile', label: () => tr('プロジェクトのファイルを開く'), group: 'global', keys: [{ key: 'o', ctrl: true }], typing: true },
  { id: 'print', label: () => tr('図を印刷'), group: 'global', keys: [{ key: 'p', ctrl: true }], typing: true },
  { id: 'undo', label: () => tr('元に戻す'), group: 'global', keys: ['Ctrl/⌘+Z'] },
  { id: 'redo', label: () => tr('やり直す'), group: 'global', keys: ['Ctrl/⌘+Shift+Z', 'Ctrl/⌘+Y'] },

  { id: 'doc', label: () => tr('選んだものの詳細(Markdown)欄を開く。何も選んでいなければ図そのもの(もう一度で閉じる)'), group: 'diagram', keys: [{ key: 'F3' }], typing: true },
  { id: 'docKey', label: () => tr('F3と同じ(詳細(Markdown)欄を開く・閉じる)。入力中は使えません'), group: 'diagram', keys: [{ key: 'm' }] },
  { id: 'pick', label: () => tr('既存のものから選んで図に追加(図を開いていなければ図の一覧)'), group: 'diagram', keys: [{ key: 'F4' }, { key: 'Space', shift: true }], typing: true },
  { id: 'add', label: () => tr('新規追加のパネルを開く'), group: 'diagram', keys: [{ key: 'Enter', alt: true }], typing: true },
  { id: 'addKey', label: () => tr('新規追加のパネルを開く(図の右上の[+]と同じ。何かを選んでいても開く)'), group: 'diagram', keys: [{ key: 'a' }] },
  { id: 'memo', label: () => tr('メモを追加(選んだものについてのメモ。何も選んでいなければ図の中央に)'), group: 'diagram', keys: [{ key: 'F8' }], typing: true },
  { id: 'removeKey', label: () => tr('選んだものを図から外す(Delete と同じ)'), group: 'object', keys: [{ key: 'x' }] },
  { id: 'purgeKey', label: () => tr('選んだものをプロジェクトから削除する(物理削除。Ctrl/⌘+Z で戻せる)'), group: 'object', keys: [{ key: 'x', shift: true }] },
  { id: 'tab', label: () => tr('次・前のオブジェクトを選ぶ'), group: 'diagram', keys: ['Tab', 'Shift+Tab'] },
  // + and - zoom, = fits the whole diagram to the screen. The same key is on different places of the keyboards (+ is Shift+= or Shift+; and = is Shift+- on a Japanese one).
  { id: 'zoomIn', label: () => tr('図を拡大'), group: 'diagram', keys: [{ key: '+' }, { key: '+', shift: true }], show: ['+'] },
  { id: 'zoomOut', label: () => tr('図を縮小'), group: 'diagram', keys: [{ key: '-' }], show: ['-'] },
  { id: 'fit', label: () => tr('図全体を一画面に収めて表示'), group: 'diagram', keys: [{ key: '=' }, { key: '=', shift: true }], show: ['='] },
  { id: 'esc', label: () => tr('選択を外す・パネルを閉じる'), group: 'diagram', keys: ['Esc'] },

  { id: 'enter', label: () => tr('選んだものを編集(F2は、編集パネルが開いているときは閉じる)'), group: 'object', keys: ['Enter', { key: 'F2' }], typing: true },
  { id: 'nums', label: () => tr('アイコンの吹き出しの操作を実行(番号は各アイコンに表示)。色パネルでは色を選ぶ(0 は色なし)'), group: 'object', keys: ['1〜9, 0'] },
  { id: 'move', label: () => tr('選んだものを動かす'), group: 'object', keys: ['←↑↓→'] },
  { id: 'del', label: () => tr('選んだものを削除'), group: 'object', keys: ['Delete', 'Backspace'] },
  { id: 'row', label: () => tr('ER図のカラム・クラスのメンバー: 上下で別の行を選ぶ、Shift+上下で並べ替え'), group: 'object', keys: ['↑↓', 'Shift+↑↓'] },
  { id: 'copy', label: () => tr('ER図のカラム・クラスのメンバー: コピー・貼り付け'), group: 'object', keys: ['Ctrl/⌘+C', 'Ctrl/⌘+V'] },
  { id: 'addRow', label: () => tr('ER図のカラム・クラスのメンバー: 1行追加'), group: 'object', keys: ['Ctrl/⌘+Enter'] },
]

export const GROUP_LABEL: Record<KeyGroup, () => string> = {
  global: () => tr('アプリ全体'),
  diagram: () => tr('図の上'),
  object: () => tr('選んだものに'),
}

// Whether the key event is this way of pressing a key.
export function matches(e: KeyboardEvent, k: KeySpec): boolean {
  if (e.isComposing || e.ctrlKey !== !!k.ctrl || e.shiftKey !== !!k.shift || e.altKey !== !!k.alt || e.metaKey) return false
  return k.key === 'Space' ? e.key === ' ' || e.code === 'Space' : e.key.toLowerCase() === k.key.toLowerCase()
}

// The shortcut a key event is, among those that App handles.
export function shortcutOf(e: KeyboardEvent): Shortcut | undefined {
  return SHORTCUTS.find((s) => s.keys.some((k) => typeof k !== 'string' && matches(e, k)))
}

// How a key is written in the help.
export const keyText = (k: KeySpec | string): string =>
  typeof k === 'string' ? k : [k.ctrl && 'Ctrl', k.alt && 'Alt', k.shift && 'Shift', k.key.length === 1 ? k.key.toUpperCase() : k.key].filter(Boolean).join('+')
