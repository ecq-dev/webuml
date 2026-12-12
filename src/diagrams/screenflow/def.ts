import { tr } from '../../i18n'
import { boxModel, type BoxConfig } from '../box/kit'

export const screenflowConfig: BoxConfig = {
  type: 'screenflow',
  group: 'flow',
  label: tr('画面遷移図'),
  description: tr('画面のつながりと、遷移のきっかけになる操作'),
  icon: 'M3 4h9v7H3z M12 13h9v7h-9z M12 7h5v4 M15 9l2 2 2-2',
  size: { width: 170, height: 90 },
  nodeWord: tr('画面'),
  linkWord: tr('遷移'),
  selfLoops: true,
  hint: tr('空いている所をダブルクリックすると、画面を追加するアイコンが出ます'),
  next: () => 'screen',
  kinds: [
    { key: 'screen', label: tr('画面'), icon: 'M3 5h18v14H3z M3 9h18', shape: 'screen', linkTo: { types: ['wireframe'], label: tr('画面レイアウト図(ダブルクリックで開く)'), keepName: true, opens: true }, placeholder: tr('例: ログイン画面'), body: { label: tr('主な項目(1行に1つ)'), placeholder: tr('例: メールアドレス') }, puml: 'rectangle' },
    { key: 'dialog', label: tr('ダイアログ'), icon: 'M6 7h12v10H6z M6 10h12', shape: 'round', placeholder: tr('例: 削除の確認'), body: { label: tr('主な項目(1行に1つ)') }, puml: 'card' },
    { key: 'error', label: tr('エラー画面'), icon: 'M12 4l9 16H3z M12 10v4 M12 17v1', shape: 'screen', stereotype: tr('エラー'), placeholder: tr('例: 通信エラー'), body: { label: tr('主な項目(1行に1つ)') }, puml: 'rectangle' },
    { key: 'decision', label: tr('条件分岐'), icon: 'M12 4l9 8-9 8-9-8z', shape: 'outline', outline: 'M50 0L100 50L50 100L0 50Z', edge: 'rhombus', size: { width: 150, height: 80 }, placeholder: tr('例: ログイン済みか'), puml: 'hexagon' },
    { key: 'external', label: tr('外部サイト'), icon: 'M5 5h14v14H5z M14 5h5v5 M19 5l-8 8', shape: 'zone', placeholder: tr('例: 決済サイト'), puml: 'cloud' },
    { key: 'start', label: tr('開始'), icon: 'M12 7a5 5 0 100 10 5 5 0 000-10z', shape: 'circle', nameless: true, puml: 'circle' },
    { key: 'end', label: tr('終了'), icon: 'M12 4a8 8 0 100 16 8 8 0 000-16z M12 8a4 4 0 100 8 4 4 0 000-8z', shape: 'final', nameless: true, puml: 'circle' },
  ],
  links: [
    { key: 'go', label: tr('遷移'), head: 'open', hint: tr('線の名前に、遷移のきっかけ(ボタン名や条件)を書きます') },
    { key: 'auto', label: tr('自動遷移'), dashed: true, head: 'filled', hint: tr('操作なしで進む遷移(タイマー、処理の完了など)') },
    { key: 'back', label: tr('戻る'), dashed: true, head: 'open' },
  ],
}

export const screenflowModel = boxModel(screenflowConfig)
