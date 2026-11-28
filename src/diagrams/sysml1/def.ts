import { tr } from '../../i18n'
import { boxModel, type BoxConfig } from '../box/kit'

// SysML v1: the diagrams UML does not have. The others (activity, sequence, state machine, use case, package) are UML's own, offered again in the new-diagram panel.

const BOX = 'M4 6h16v12H4z'
const BLOCK = 'M4 5h16v14H4z M4 10h16'
const REQUIREMENT = 'M4 5h16v14H4z M4 10h16 M8 14h8'
const PORT = 'M9 9h6v6H9z'
const CONSTRAINT = 'M7 6h10a4 4 0 014 4v4a4 4 0 01-4 4H7a4 4 0 01-4-4v-4a4 4 0 014-4z M8 12h8'
const PORT_SIZE = { width: 16, height: 16 }

export const bddConfig: BoxConfig = {
  type: 'sysml1bdd',
  group: 'sysml1-structure',
  label: tr('ブロック定義図'),
  description: tr('ブロックと、その構成・汎化の関係(bdd)'),
  icon: 'M9 3h6v5H9z M3 15h6v5H3z M15 15h6v5h-6z M12 8v4 M6 15v-3h12v3',
  size: { width: 170, height: 80 },
  nodeWord: tr('ブロック'),
  linkWord: tr('関係'),
  ends: true,
  hint: tr('空いている所をダブルクリックすると、ブロックなどを追加するアイコンが出ます'),
  next: () => 'block',
  kinds: [
    { key: 'block', label: tr('ブロック'), icon: BLOCK, shape: 'box', stereotype: 'block', placeholder: tr('例: 車両'), body: { label: tr('プロパティ(1行に1つ)'), placeholder: tr('例: values: mass : kg') }, puml: 'class' },
    { key: 'constraint', label: tr('制約ブロック'), icon: BLOCK, shape: 'box', stereotype: 'constraint', placeholder: tr('例: 質量の合計'), body: { label: tr('制約式とパラメータ(1行に1つ)'), placeholder: tr('例: {total = a + b}') }, puml: 'class' },
    { key: 'interface', label: tr('インターフェースブロック'), icon: BLOCK, shape: 'box', stereotype: 'interfaceBlock', placeholder: tr('例: 燃料ポート'), body: { label: tr('プロパティ(1行に1つ)') }, puml: 'class' },
    { key: 'valueType', label: tr('値型'), icon: BOX, shape: 'box', stereotype: 'valueType', placeholder: tr('例: kg'), body: { label: tr('単位・量など(1行に1つ)') }, puml: 'class' },
  ],
  links: [
    { key: 'composition', label: tr('合成'), head: 'none', whole: true, hint: tr('全体から部分へ引きます') },
    { key: 'aggregation', label: tr('共有'), head: 'none', whole: 'shared', hint: tr('全体から部分へ引きます') },
    { key: 'generalization', label: tr('汎化'), head: 'hollow', hint: tr('特殊なものから一般的なものへ引きます') },
    { key: 'association', label: tr('関連'), head: 'open' },
    { key: 'dependency', label: tr('依存'), dashed: true, head: 'open' },
  ],
}

export const ibdConfig: BoxConfig = {
  type: 'sysml1ibd',
  group: 'sysml1-structure',
  label: tr('内部ブロック図'),
  description: tr('ブロックの中のパートと、ポートの接続(ibd)'),
  icon: 'M3 4h18v16H3z M6 9h5v6H6z M14 9h4v6h-4z M11 12h3',
  size: { width: 160, height: 60 },
  nodeWord: tr('パート'),
  linkWord: tr('コネクタ'),
  ends: true,
  hint: tr('空いている所をダブルクリックすると、パートやポートを追加するアイコンが出ます'),
  next: () => 'part',
  kinds: [
    { key: 'part', label: tr('パート'), icon: BOX, shape: 'box', holds: true, placeholder: tr('例: エンジン : Engine'), body: { label: tr('値(1行に1つ)') }, puml: 'rectangle' },
    { key: 'port', label: tr('ポート'), icon: PORT, shape: 'port', size: PORT_SIZE, placeholder: tr('例: 燃料入口'), puml: 'rectangle' },
  ],
  links: [
    { key: 'connector', label: tr('コネクタ'), head: 'none' },
    { key: 'itemflow', label: tr('アイテムフロー'), head: 'filled', hint: tr('ラベルに流れるものを書きます') },
  ],
}

export const requirementConfig: BoxConfig = {
  type: 'sysml1req',
  group: 'sysml1-requirement',
  label: tr('SysML v1 要求図'),
  description: tr('要求と、派生・充足・検証の関係(req)'),
  icon: REQUIREMENT,
  size: { width: 200, height: 90 },
  nodeWord: tr('要求'),
  linkWord: tr('関係'),
  hint: tr('空いている所をダブルクリックすると、要求などを追加するアイコンが出ます'),
  next: () => 'requirement',
  kinds: [
    { key: 'requirement', label: tr('要求'), icon: REQUIREMENT, shape: 'box', stereotype: 'requirement', editStereotype: true, stereotypeLabel: 'ID', placeholder: tr('例: 車両質量'), body: { label: tr('要求の文'), placeholder: tr('例: 車両の質量は 2000kg 以下とする') }, puml: 'class' },
    { key: 'block', label: tr('ブロック'), icon: BLOCK, shape: 'box', stereotype: 'block', placeholder: tr('例: 車両'), puml: 'class' },
    { key: 'testCase', label: tr('テストケース'), icon: 'M4 6h16v12H4z M8 12l3 3 5-6', shape: 'box', stereotype: 'testCase', placeholder: tr('例: 質量試験'), body: { label: tr('説明') }, puml: 'class' },
  ],
  links: [
    { key: 'containment', label: tr('含む'), head: 'none', whole: true, hint: tr('親の要求から子の要求へ引きます') },
    { key: 'deriveReqt', label: 'deriveReqt', dashed: true, head: 'open', word: 'deriveReqt', hint: tr('派生した要求から元の要求へ引きます') },
    { key: 'satisfy', label: 'satisfy', dashed: true, head: 'open', word: 'satisfy', hint: tr('ブロックから要求へ引きます') },
    { key: 'verify', label: 'verify', dashed: true, head: 'open', word: 'verify', hint: tr('テストケースから要求へ引きます') },
    { key: 'refine', label: 'refine', dashed: true, head: 'open', word: 'refine' },
    { key: 'trace', label: 'trace', dashed: true, head: 'open', word: 'trace' },
  ],
}

export const parametricConfig: BoxConfig = {
  type: 'sysml1par',
  group: 'sysml1-structure',
  label: tr('パラメトリック図'),
  description: tr('制約式と値のつながり(par)'),
  icon: 'M3 6h8a3 3 0 013 3v6a3 3 0 01-3 3H3z M14 12h3 M17 9h4v6h-4z',
  size: { width: 190, height: 80 },
  nodeWord: tr('要素'),
  linkWord: tr('バインド'),
  hint: tr('空いている所をダブルクリックすると、制約や値を追加するアイコンが出ます'),
  next: (n) => (n.kind === 'constraint' ? 'value' : 'constraint'),
  kinds: [
    { key: 'constraint', label: tr('制約'), icon: CONSTRAINT, shape: 'round', stereotype: 'constraint', placeholder: tr('例: 合計 : 質量の合計'), body: { label: tr('制約式'), placeholder: tr('例: {total = a + b}') }, puml: 'rectangle' },
    { key: 'value', label: tr('値'), icon: BOX, shape: 'box', placeholder: tr('例: 車両.質量'), body: { label: tr('値・単位') }, puml: 'rectangle' },
    { key: 'parameter', label: tr('パラメータ'), icon: PORT, shape: 'port', size: PORT_SIZE, placeholder: tr('例: total'), puml: 'rectangle' },
    { key: 'frame', label: tr('ブロックの枠'), icon: 'M3 4h18v16H3z', shape: 'zone', holds: true, placeholder: tr('例: 車両'), puml: 'rectangle' },
  ],
  links: [{ key: 'binding', label: tr('バインド'), head: 'none', hint: tr('パラメータと値をつなぎます') }],
}

export const bddModel = boxModel(bddConfig)
export const ibdModel = boxModel(ibdConfig)
export const requirementModel = boxModel(requirementConfig)
export const parametricModel = boxModel(parametricConfig)
