import { tr } from '../../i18n'
import { boxModel, type BoxConfig } from '../box/kit'

const ICON = {
  screen: 'M7 3h10a1 1 0 011 1v16a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1z M6 6h12 M11 18h2',
  section: 'M4 6h16v12H4z M4 10h16',
  header: 'M3 5h18v4H3z M6 7h.01 M9 7h6',
  button: 'M4 8h16v8H4z M9 12h6',
  input: 'M3 8h18v8H3z M6 12h5',
  text: 'M5 7h14 M5 12h14 M5 17h9',
  image: 'M4 5h16v14H4z M4 16l5-5 4 4 3-3 4 4 M9 9h.01',
  checkbox: 'M5 5h14v14H5z M8 12l3 3 5-6',
  select: 'M3 8h18v8H3z M15 11l2 2 2-2',
  list: 'M4 6h2 M9 6h11 M4 12h2 M9 12h11 M4 18h2 M9 18h11',
  tabs: 'M3 8h6V5h6v3h6 M3 8v11h18V8',
}

// The layout of a screen, for designing the UI of an app: a screen holds sections, and sections hold the parts (buttons, fields, images...).
export const wireframeConfig: BoxConfig = {
  type: 'wireframe',
  group: 'flow',
  label: tr('画面レイアウト図'),
  description: tr('画面の中に、ボタン・入力欄・画像などの部品を並べて、アプリのUIを設計する'),
  icon: ICON.screen,
  size: { width: 150, height: 40 },
  nodeWord: tr('画面・部品'),
  linkWord: tr('遷移'),
  hint: tr('空いている所をダブルクリックして「画面」を置き、その中にヘッダー・ボタン・入力欄などの部品をドラッグして置きます'),
  next: (n) => (n.kind === 'screen' ? 'screen' : n.kind),
  kinds: [
    { key: 'screen', label: tr('画面'), icon: ICON.screen, shape: 'screen', holds: true, sized: true, size: { width: 360, height: 560 }, placeholder: tr('例: ログイン画面'), puml: 'rectangle' },
    { key: 'section', label: tr('区画'), icon: ICON.section, shape: 'zone', holds: true, sized: true, size: { width: 320, height: 160 }, placeholder: tr('例: 入力フォーム'), puml: 'frame' },
    { key: 'header', label: tr('ヘッダー'), icon: ICON.header, shape: 'widget', size: { width: 320, height: 40 }, placeholder: tr('例: アプリ名'), puml: 'rectangle' },
    { key: 'text', label: tr('テキスト'), icon: ICON.text, shape: 'widget', size: { width: 200, height: 28 }, placeholder: tr('例: 会員登録はこちら'), puml: 'label' },
    { key: 'image', label: tr('画像'), icon: ICON.image, shape: 'widget', size: { width: 160, height: 100 }, placeholder: tr('例: ロゴ'), puml: 'rectangle' },
    { key: 'input', label: tr('入力欄'), icon: ICON.input, shape: 'widget', size: { width: 280, height: 40 }, placeholder: tr('例: メールアドレス'), puml: 'rectangle' },
    { key: 'select', label: tr('選択欄'), icon: ICON.select, shape: 'widget', size: { width: 280, height: 40 }, placeholder: tr('例: 都道府県'), puml: 'rectangle' },
    { key: 'checkbox', label: tr('チェック'), icon: ICON.checkbox, shape: 'widget', size: { width: 200, height: 28 }, placeholder: tr('例: ログインしたままにする'), puml: 'label' },
    { key: 'button', label: tr('ボタン'), icon: ICON.button, shape: 'widget', size: { width: 280, height: 44 }, placeholder: tr('例: ログイン'), puml: 'rectangle' },
    { key: 'list', label: tr('リスト'), icon: ICON.list, shape: 'widget', size: { width: 280, height: 120 }, placeholder: tr('例: 注文一覧'), body: { label: tr('行(1行に1つ)'), placeholder: tr('例: 注文 #1001') }, puml: 'rectangle' },
    { key: 'tabs', label: tr('タブ'), icon: ICON.tabs, shape: 'widget', size: { width: 320, height: 40 }, placeholder: tr('例: メインのタブ'), body: { label: tr('タブ名(1行に1つ。先頭が選択中)'), placeholder: tr('例: ホーム') }, puml: 'rectangle' },
  ],
  links: [
    { key: 'go', label: tr('遷移'), head: 'open', hint: tr('ボタンなどから、移る先の画面へ引きます。線の名前に操作を書けます') },
    { key: 'note', label: tr('関連'), dashed: true, head: 'none' },
  ],
}

export const wireframeModel = boxModel(wireframeConfig)
