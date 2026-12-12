import { tr } from '../../i18n'
import { boxModel, type BoxConfig } from '../box/kit'

const ICON = {
  longlived: 'M5 7a3 3 0 106 0 3 3 0 00-6 0z M5 17a3 3 0 106 0 3 3 0 00-6 0z M8 10v4 M19 5v14 M16 8l3-3 3 3',
  topic: 'M6 4v16 M6 8h6a4 4 0 014 4v8 M14 18l2 2 2-2',
  release: 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z',
  env: 'M3 5h18v14H3z M3 10h18 M7 7.5h.01',
}

export const gitbranchConfig: BoxConfig = {
  type: 'gitbranch',
  group: 'flow',
  label: tr('ブランチ戦略図'),
  description: tr('Gitのブランチの種類と、分岐・マージの方法'),
  icon: ICON.longlived,
  size: { width: 170, height: 64 },
  nodeWord: tr('ブランチ'),
  linkWord: tr('分岐・マージ'),
  hint: tr('空いている所をダブルクリックすると、ブランチを追加するアイコンが出ます'),
  next: (n) => (n.kind === 'longlived' ? 'topic' : 'longlived'),
  follows: (n) => (n.kind === 'longlived' ? ['topic', 'longlived', 'release', 'env'] : n.kind === 'topic' ? ['longlived', 'topic', 'release'] : ['longlived', 'env']),
  kinds: [
    { key: 'longlived', label: tr('長期ブランチ'), icon: ICON.longlived, shape: 'round', placeholder: tr('例: main'), body: { label: tr('役割・ルール(1行に1つ)'), placeholder: tr('例: 本番と同じ内容だけを置く') }, puml: 'rectangle' },
    { key: 'topic', label: tr('作業ブランチ'), icon: ICON.topic, shape: 'box', placeholder: tr('例: feature/ログイン'), body: { label: tr('役割・ルール(1行に1つ)'), placeholder: tr('例: develop から切り、終わったら削除') }, puml: 'rectangle' },
    { key: 'release', label: tr('リリース(タグ)'), icon: ICON.release, shape: 'ellipse', size: { width: 120, height: 56 }, placeholder: tr('例: v1.0'), puml: 'usecase' },
    { key: 'env', label: tr('環境'), icon: ICON.env, shape: 'zone', size: { width: 150, height: 64 }, placeholder: tr('例: 本番環境'), puml: 'cloud' },
  ],
  links: [
    { key: 'branch', label: tr('分岐'), dashed: true, head: 'open', hint: tr('どのブランチから切るかを表します(元のブランチから、新しいブランチへ)') },
    { key: 'merge', label: tr('マージ'), head: 'filled', hint: tr('線の名前にマージの方法(スカッシュ、--no-ff、ファストフォワードなど)を書きます') },
    { key: 'rebase', label: tr('リベース'), dashed: true, head: 'hollow', hint: tr('取り込む前に、元のブランチの最新に追いつかせる操作') },
    { key: 'deploy', label: tr('デプロイ'), dashed: true, head: 'filled', hint: tr('ブランチを環境に反映する流れ') },
  ],
}

export const gitbranchModel = boxModel(gitbranchConfig)
