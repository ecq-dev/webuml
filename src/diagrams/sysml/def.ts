import { tr } from '../../i18n'
import type { BoxDiagram, Project } from '../../types'
import { boxModel, parentOf, type BoxConfig } from '../box/kit'
import { entryKey, readAction, readInterconnect, readRequirement, readState, readStructure, type Parsed } from './read'
import { syncFromText, type Syncer } from './sync'
import { nameKeys, toActionText, toInterconnectText, toRequirementText, toStateText, toStructureText } from './text'

// SysML v2: the views of a model, in its own terms, each writing the textual notation of what it shows.

const BOX = 'M4 6h16v12H4z'
const PACKAGE = 'M3 8h8V5H3z M3 8h18v11H3z'
const REQUIREMENT = 'M4 5h16v14H4z M4 10h16 M8 14h8'

export const sysmlRequirementConfig: BoxConfig = {
  type: 'sysmlrequirement',
  group: 'sysml-requirement',
  label: tr('SysML v2 要求図'),
  description: tr('要求と、それを満たす部品・検証の関係'),
  icon: REQUIREMENT,
  size: { width: 200, height: 90 },
  nodeWord: tr('要求'),
  linkWord: tr('関係'),
  hint: tr('空いている所をダブルクリックすると、要求などを追加するアイコンが出ます'),
  next: () => 'requirement',
  kinds: [
    { key: 'requirement', label: 'requirement', icon: REQUIREMENT, shape: 'box', stereotype: 'requirement', editStereotype: true, stereotypeLabel: 'ID', placeholder: tr('例: 車両質量'), body: { label: tr('要求の文'), placeholder: tr('例: 車両の質量は 2000kg 以下とする') }, puml: 'class' },
    { key: 'requirementdef', label: 'requirement def', icon: REQUIREMENT, shape: 'box', stereotype: 'requirement def', editStereotype: true, stereotypeLabel: 'ID', placeholder: tr('例: 質量の制限'), body: { label: tr('要求の文') }, puml: 'class' },
    { key: 'part', label: 'part', icon: BOX, shape: 'box', stereotype: 'part', placeholder: tr('例: vehicle : Vehicle'), puml: 'class' },
    { key: 'verification', label: 'verification', icon: 'M4 6h16v12H4z M8 12l3 3 5-6', shape: 'box', stereotype: 'verification', placeholder: tr('例: 質量試験'), body: { label: tr('説明') }, puml: 'class' },
  ],
  links: [
    { key: 'satisfy', label: 'satisfy', dashed: true, head: 'open', word: 'satisfy', hint: tr('part から要求へ引きます') },
    { key: 'verify', label: 'verify', dashed: true, head: 'open', word: 'verify', hint: tr('verification から要求へ引きます') },
    { key: 'contain', label: tr('含む'), head: 'none', whole: true, hint: tr('親の要求から子の要求へ引きます') },
    { key: 'derive', label: 'derive', dashed: true, head: 'open', word: 'derive' },
    { key: 'refine', label: 'refine', dashed: true, head: 'open', word: 'refine' },
    { key: 'trace', label: 'trace', dashed: true, head: 'open', word: 'trace' },
  ],
}

export const sysmlStructureConfig: BoxConfig = {
  type: 'sysmlstructure',
  group: 'sysml-structure',
  label: tr('SysML v2 構造図'),
  description: tr('part def と part、汎化と合成(General View)'),
  icon: 'M9 3h6v5H9z M3 15h6v5H3z M15 15h6v5h-6z M12 8v4 M6 15v-3h12v3',
  size: { width: 170, height: 70 },
  nodeWord: tr('要素'),
  linkWord: tr('関係'),
  ends: true,
  hint: tr('空いている所をダブルクリックすると、part def などを追加するアイコンが出ます'),
  next: () => 'partdef',
  kinds: [
    { key: 'partdef', label: 'part def', icon: BOX, shape: 'box', stereotype: 'part def', placeholder: tr('例: Vehicle'), body: { label: tr('属性(1行に1つ)'), placeholder: tr('例: mass : Real') }, puml: 'class' },
    { key: 'part', label: 'part', icon: 'M4 6h16v12H4z M8 10h8', shape: 'round', stereotype: 'part', placeholder: tr('例: vehicle : Vehicle'), body: { label: tr('属性(1行に1つ)'), placeholder: tr('例: mass : Real') }, puml: 'class' },
    { key: 'attributedef', label: 'attribute def', icon: 'M4 6h16v12H4z M8 12h8', shape: 'box', stereotype: 'attribute def', placeholder: tr('例: Mass'), puml: 'class' },
    { key: 'portdef', label: 'port def', icon: 'M9 9h6v6H9z', shape: 'box', stereotype: 'port def', placeholder: tr('例: FuelPort'), body: { label: tr('属性(1行に1つ)') }, puml: 'class' },
    { key: 'itemdef', label: 'item def', icon: 'M6 8l6-3 6 3v8l-6 3-6-3z', shape: 'box', stereotype: 'item def', placeholder: tr('例: Fuel'), puml: 'class' },
    { key: 'package', label: 'package', icon: PACKAGE, shape: 'package', holds: true, placeholder: tr('例: 車両'), puml: 'package' },
  ],
  links: [
    { key: 'composition', label: tr('合成'), head: 'none', whole: true, hint: tr('全体から部分へ引きます。ラベルが部分の名前になります') },
    { key: 'specializes', label: tr('汎化(:>)'), head: 'hollow', hint: tr('特殊なものから一般的なものへ引きます') },
    { key: 'typing', label: tr('型(:)'), dashed: true, head: 'hollow', hint: tr('part から part def へ引きます') },
  ],
}

export const sysmlInterconnectConfig: BoxConfig = {
  type: 'sysmlinterconnect',
  group: 'sysml-structure',
  label: tr('SysML v2 相互接続図'),
  description: tr('part の中の構成と、port どうしの接続(Interconnection View)'),
  icon: 'M3 4h18v16H3z M6 9h5v6H6z M14 9h4v6h-4z M11 12h3',
  size: { width: 150, height: 60 },
  nodeWord: tr('要素'),
  linkWord: tr('接続'),
  hint: tr('空いている所をダブルクリックすると、part や port を追加するアイコンが出ます'),
  next: () => 'part',
  kinds: [
    { key: 'part', label: 'part', icon: BOX, shape: 'box', stereotype: 'part', holds: true, placeholder: tr('例: engine : Engine'), body: { label: tr('属性(1行に1つ)') }, puml: 'rectangle' },
    { key: 'port', label: 'port', icon: 'M9 9h6v6H9z', shape: 'port', size: { width: 16, height: 16 }, placeholder: tr('例: fuelIn : FuelPort'), puml: 'rectangle' },
  ],
  links: [
    { key: 'connect', label: 'connect', head: 'none' },
    { key: 'flow', label: 'flow', head: 'filled', hint: tr('ラベルが流れの名前になります') },
    { key: 'interface', label: 'interface', head: 'none', dashed: true, word: 'interface' },
  ],
}

export const sysmlActionConfig: BoxConfig = {
  type: 'sysmlaction',
  group: 'sysml-behavior',
  label: tr('SysML v2 アクションフロー図'),
  description: tr('アクションの順序と分岐(Action Flow View)'),
  icon: 'M12 3v3 M7 6h10v4H7z M12 10v2 M12 12l4 3-4 3-4-3z M12 18v3',
  size: { width: 150, height: 54 },
  nodeWord: tr('アクション'),
  linkWord: tr('順序'),
  hint: tr('空いている所をダブルクリックすると、action や分岐を追加するアイコンが出ます'),
  next: () => 'action',
  kinds: [
    { key: 'action', label: 'action', icon: 'M6 7h12a3 3 0 013 3v4a3 3 0 01-3 3H6a3 3 0 01-3-3v-4a3 3 0 013-3z', shape: 'round', placeholder: tr('例: 燃料を供給する'), body: { label: tr('説明') }, puml: 'rectangle' },
    { key: 'decide', label: 'decide', icon: 'M12 4l8 8-8 8-8-8z', shape: 'diamond', placeholder: tr('例: 燃料の確認'), puml: 'hexagon' },
    { key: 'merge', label: 'merge', icon: 'M12 4l8 8-8 8-8-8z M12 9v6', shape: 'diamond', placeholder: tr('例: 合流'), puml: 'hexagon' },
    { key: 'fork', label: 'fork', icon: 'M3 11h18v2H3z M8 13v6 M16 13v6', shape: 'bar', placeholder: tr('例: 分岐'), puml: 'rectangle' },
    { key: 'join', label: 'join', icon: 'M3 11h18v2H3z M8 5v6 M16 5v6', shape: 'bar', placeholder: tr('例: 同期'), puml: 'rectangle' },
    { key: 'start', label: 'start', icon: 'M12 7a5 5 0 100 10 5 5 0 000-10z', shape: 'circle', nameless: true, puml: 'circle' },
    { key: 'done', label: 'done', icon: 'M12 4a8 8 0 100 16 8 8 0 000-16z M12 8a4 4 0 100 8 4 4 0 000-8z', shape: 'final', nameless: true, puml: 'circle' },
  ],
  links: [{ key: 'succession', label: tr('順序(first ... then)'), head: 'open', hint: tr('ラベルは条件になります') }],
}

export const sysmlStateConfig: BoxConfig = {
  type: 'sysmlstate',
  group: 'sysml-behavior',
  label: tr('SysML v2 状態遷移図'),
  description: tr('状態と遷移(State Transition View)'),
  icon: 'M3 8a3 3 0 013-3h4a3 3 0 013 3v2a3 3 0 01-3 3H6a3 3 0 01-3-3z M13 14h5a3 3 0 013 3v1a3 3 0 01-3 3h-5 M10 13l4 3',
  size: { width: 150, height: 54 },
  nodeWord: tr('状態'),
  linkWord: tr('遷移'),
  selfLoops: true,
  hint: tr('空いている所をダブルクリックすると、state などを追加するアイコンが出ます'),
  next: () => 'state',
  kinds: [
    { key: 'state', label: 'state', icon: 'M6 7h12a3 3 0 013 3v4a3 3 0 01-3 3H6a3 3 0 01-3-3v-4a3 3 0 013-3z', shape: 'round', holds: true, placeholder: tr('例: 走行中'), body: { label: tr('動作(1行に1つ)'), placeholder: 'entry / 初期化' }, puml: 'rectangle' },
    { key: 'entry', label: 'entry', icon: 'M12 7a5 5 0 100 10 5 5 0 000-10z', shape: 'circle', nameless: true, puml: 'circle' },
    { key: 'final', label: 'done', icon: 'M12 4a8 8 0 100 16 8 8 0 000-16z M12 8a4 4 0 100 8 4 4 0 000-8z', shape: 'final', nameless: true, puml: 'circle' },
  ],
  links: [{ key: 'transition', label: 'transition', head: 'open', hint: tr('ラベルは「イベント [条件] / 動作」と書きます') }],
}

// Which name a box has in its text, where it is not just its own: the start and end marks are shared, an entry mark is told by what holds it.
const keysWith = (special: (c: BoxConfig, d: BoxDiagram, n: BoxDiagram['nodes'][number], names: Map<string, string>) => string | undefined) => (c: BoxConfig, d: BoxDiagram) => {
  const names = nameKeys(c, d)
  return new Map([...names].map(([id, key]) => [id, special(c, d, d.nodes.find((n) => n.id === id)!, names) ?? key]))
}

const withText = (c: BoxConfig, text: (c: BoxConfig, d: BoxDiagram) => string, read: Syncer['read'], keys: Syncer['keys'] = nameKeys) => {
  const syncer: Syncer = { read, write: text, keys }
  const model = boxModel(c, [{ id: 'sysml', label: `SysML v2 (${c.label})`, title: tr('SysML v2 に書き出し'), ext: '.sysml', generate: (_p: Project, d: BoxDiagram) => text(c, d) }])
  return { ...model, code: { exportId: 'sysml', apply: (d: BoxDiagram, source: string) => syncFromText(c, d, source, syncer) } }
}

// The definitions and the parts a structure diagram has, which tell a part written `part x : Def;` from a line of a definition.
const structureRead = (c: BoxConfig): Syncer['read'] => (src, d): Parsed => {
  const names = nameKeys(c, d)
  const named = (kinds: string[]) => d.nodes.filter((n) => kinds.includes(n.kind)).map((n) => names.get(n.id)!)
  return readStructure(src, named(['partdef']), named(['part']))
}

export const sysmlRequirementModel = withText(sysmlRequirementConfig, toRequirementText, readRequirement)
export const sysmlStructureModel = withText(sysmlStructureConfig, toStructureText, structureRead(sysmlStructureConfig))
export const sysmlInterconnectModel = withText(sysmlInterconnectConfig, toInterconnectText, readInterconnect)
export const sysmlActionModel = withText(sysmlActionConfig, toActionText, readAction, keysWith((_c, _d, n) => (n.kind === 'start' || n.kind === 'done' ? n.kind : undefined)))
export const sysmlStateModel = withText(
  sysmlStateConfig,
  toStateText,
  readState,
  keysWith((c, d, n, names) => (n.kind === 'final' ? 'done' : n.kind === 'entry' ? entryKey(names.get(parentOf(c, d, n)?.id ?? '')) : undefined)),
)
