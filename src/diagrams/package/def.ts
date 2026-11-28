import { tr } from '../../i18n'
import { boxModel, type BoxConfig } from '../box/kit'

export const packageConfig: BoxConfig = {
  type: 'package',
  group: 'structure',
  label: tr('パッケージ図'),
  description: tr('パッケージのまとまりと依存関係'),
  icon: 'M3 8h8V5H3z M3 8h18v11H3z',
  size: { width: 150, height: 70 },
  nodeWord: tr('パッケージ'),
  linkWord: tr('依存'),
  hint: tr('空いている所をダブルクリックすると、パッケージなどを追加するアイコンが出ます'),
  kinds: [
    { key: 'package', label: tr('パッケージ'), icon: 'M3 8h8V5H3z M3 8h18v11H3z', shape: 'package', holds: true, editStereotype: true, placeholder: tr('例: 注文管理'), body: { label: tr('含む要素(1行に1つ)'), placeholder: tr('例: 注文') }, puml: 'package' },
    { key: 'class', label: tr('クラス'), icon: 'M4 5h16v14H4z M4 10h16', shape: 'box', editStereotype: true, placeholder: tr('例: 注文'), puml: 'class' },
  ],
  links: [
    { key: 'dependency', label: tr('依存'), dashed: true, head: 'open' },
    { key: 'import', label: 'import', dashed: true, head: 'open', word: 'import' },
    { key: 'access', label: 'access', dashed: true, head: 'open', word: 'access' },
    { key: 'merge', label: 'merge', dashed: true, head: 'open', word: 'merge' },
  ],
}

export const packageModel = boxModel(packageConfig)
