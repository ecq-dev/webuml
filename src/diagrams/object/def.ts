import { tr } from '../../i18n'
import { boxModel, type BoxConfig } from '../box/kit'

export const objectConfig: BoxConfig = {
  type: 'object',
  group: 'structure',
  label: tr('オブジェクト図'),
  description: tr('ある時点のインスタンスと、その値・リンク'),
  icon: 'M4 5h16v14H4z M4 10h16 M8 7.5h8',
  size: { width: 170, height: 70 },
  nodeWord: tr('オブジェクト'),
  linkWord: tr('リンク'),
  ends: true,
  hint: tr('空いている所をダブルクリックすると、オブジェクトを追加するアイコンが出ます'),
  kinds: [
    {
      key: 'object',
      label: tr('オブジェクト'),
      icon: 'M4 5h16v14H4z M4 10h16 M8 7.5h8',
      shape: 'box',
      title: 'instance',
      placeholder: tr('例: 注文1'),
      body: { label: tr('値(1行に1つ)'), placeholder: tr('例: 合計 = 3000') },
      linkTo: { types: ['class'], element: true, label: tr('クラス図'), elementLabel: tr('クラス') },
      puml: 'object',
    },
  ],
  links: [{ key: 'link', label: tr('リンク'), head: 'none' }],
}

export const objectModel = boxModel(objectConfig)
