import { tr } from '../../i18n'
import { boxModel, type BoxConfig } from '../box/kit'

export const compositeConfig: BoxConfig = {
  type: 'composite',
  group: 'structure',
  label: tr('コンポジット構造図'),
  description: tr('クラスの内部構造(部品・ポート・コネクタ)'),
  icon: 'M3 4h18v16H3z M6 9h5v6H6z M14 9h5v6h-5z M11 12h3',
  size: { width: 150, height: 60 },
  nodeWord: tr('部品'),
  linkWord: tr('コネクタ'),
  ends: true,
  hint: tr('空いている所をダブルクリックすると、クラスや部品を追加するアイコンが出ます'),
  next: (n) => (n.kind === 'class' ? 'part' : n.kind),
  kinds: [
    { key: 'class', label: tr('クラス'), icon: 'M3 4h18v16H3z', shape: 'box', holds: true, editStereotype: true, placeholder: tr('例: 注文サービス'), puml: 'rectangle' },
    { key: 'part', label: tr('部品'), icon: 'M6 8h12v8H6z', shape: 'box', editStereotype: true, placeholder: tr('例: 検証 : Validator'), puml: 'rectangle' },
    { key: 'port', label: tr('ポート'), icon: 'M9 9h6v6H9z', shape: 'port', size: { width: 16, height: 16 }, stereotype: 'port', placeholder: tr('例: api'), puml: 'rectangle' },
    { key: 'collaboration', label: tr('コラボレーション'), icon: 'M12 6c5 0 9 3 9 6s-4 6-9 6-9-3-9-6 4-6 9-6z', shape: 'ellipse', placeholder: tr('例: 注文処理'), puml: 'usecase' },
  ],
  links: [
    { key: 'connector', label: tr('コネクタ'), head: 'none' },
    { key: 'dependency', label: tr('依存'), dashed: true, head: 'open' },
    { key: 'role', label: tr('役割'), dashed: true, head: 'none', hint: tr('コラボレーションと、その役割を担う部品をつなぎます') },
  ],
}

export const compositeModel = boxModel(compositeConfig)
