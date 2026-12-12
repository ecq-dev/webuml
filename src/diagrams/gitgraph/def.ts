import { tr } from '../../i18n'
import { boxModel, type BoxConfig } from '../box/kit'

const ICON = {
  lane: 'M3 6h18 M3 12h18 M3 18h18',
  commit: 'M12 8a4 4 0 100 8 4 4 0 000-8z M3 12h5 M16 12h5',
  tag: 'M4 5h9l7 7-7 7H4z M8 10h.01',
}

// The history of branches as in a branch strategy figure: a horizontal line for each branch, a circle for each commit lying on it, arrows for the ways of merging.
export const gitgraphConfig: BoxConfig = {
  type: 'gitgraph',
  group: 'flow',
  label: tr('ブランチ履歴図'),
  description: tr('ブランチを横線に、コミットを丸に、マージの経路を矢印に描く'),
  icon: ICON.lane,
  size: { width: 90, height: 36 },
  nodeWord: tr('ブランチ・コミット'),
  linkWord: tr('矢印'),
  hint: tr('空いている所をダブルクリックして「ブランチ(横線)」を置き、その上にコミットを置きます'),
  next: (n) => (n.kind === 'lane' ? 'commit' : n.kind),
  follows: (n) =>
    n.kind === 'commit'
      ? [
          { kind: 'commit', arrow: 'none' },
          { kind: 'tag', how: 'tagged' },
        ]
      : n.kind === 'tag'
        ? ['commit']
        : [],
  growDown: (_from, kind) => kind === 'tag',
  kinds: [
    { key: 'lane', label: tr('ブランチ(横線)'), icon: ICON.lane, shape: 'lane', holds: true, sized: true, size: { width: 980, height: 64 }, placeholder: tr('例: main'), puml: 'rectangle' },
    { key: 'commit', label: tr('コミット'), icon: ICON.commit, shape: 'circle', size: { width: 24, height: 24 }, blank: true, onLane: true, placeholder: tr('例: ログインを追加'), puml: 'circle' },
    { key: 'tag', label: tr('タグ'), icon: ICON.tag, shape: 'round', size: { width: 90, height: 36 }, placeholder: tr('例: v1.0'), puml: 'card' },
  ],
  links: [
    { key: 'merge', label: tr('マージ'), head: 'filled', hint: tr('マージの経路です。線の名前に、方法(スカッシュ、--no-ff など)を書けます') },
    { key: 'branch', label: tr('分岐'), dashed: true, head: 'filled', hint: tr('どのコミットから、新しいブランチを切るかを表します') },
    { key: 'tagged', label: tr('タグ付け'), dashed: true, head: 'none' },
  ],
}

export const gitgraphModel = boxModel(gitgraphConfig)
