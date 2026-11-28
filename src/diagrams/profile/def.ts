import { tr } from '../../i18n'
import { boxModel, type BoxConfig } from '../box/kit'

export const profileConfig: BoxConfig = {
  type: 'profile',
  group: 'structure',
  label: tr('プロファイル図'),
  description: tr('ステレオタイプによるUMLの拡張'),
  icon: 'M3 8h8V5H3z M3 8h18v11H3z M8 13h8',
  size: { width: 170, height: 64 },
  nodeWord: tr('要素'),
  linkWord: tr('関係'),
  hint: tr('空いている所をダブルクリックすると、プロファイルやステレオタイプを追加するアイコンが出ます'),
  kinds: [
    { key: 'profile', label: tr('プロファイル'), icon: 'M3 8h8V5H3z M3 8h18v11H3z', shape: 'package', stereotype: 'profile', holds: true, placeholder: tr('例: Web拡張'), puml: 'package' },
    { key: 'metaclass', label: tr('メタクラス'), icon: 'M4 5h16v14H4z', shape: 'box', stereotype: 'metaclass', placeholder: tr('例: Class'), puml: 'class' },
    { key: 'stereotype', label: tr('ステレオタイプ'), icon: 'M4 5h16v14H4z M4 10h16', shape: 'box', stereotype: 'stereotype', placeholder: tr('例: Entity'), body: { label: tr('タグ定義(1行に1つ)'), placeholder: tr('例: table: String') }, puml: 'class' },
  ],
  links: [
    { key: 'extension', label: tr('拡張'), head: 'filled', hint: tr('ステレオタイプからメタクラスへ引きます') },
    { key: 'generalization', label: tr('汎化'), head: 'hollow' },
    { key: 'apply', label: tr('適用'), dashed: true, head: 'open', word: 'apply' },
    { key: 'dependency', label: tr('依存'), dashed: true, head: 'open' },
  ],
}

export const profileModel = boxModel(profileConfig)
