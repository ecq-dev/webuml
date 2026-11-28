import { tr } from '../../i18n'
import { boxModel, type BoxConfig } from '../box/kit'

export const flowchartConfig: BoxConfig = {
  type: 'flowchart',
  group: 'flow',
  label: tr('フローチャート'),
  description: tr('処理や業務の流れを、JISの記号で描く'),
  icon: 'M8 3h8v4H8z M12 7v3 M12 10l5 3-5 3-5-3z M12 16v2 M8 18h8v3H8z',
  size: { width: 150, height: 60 },
  nodeWord: tr('記号'),
  linkWord: tr('流れ'),
  hint: tr('空いている所をダブルクリックすると、記号を追加するアイコンが出ます'),
  next: (n) => (n.kind === 'terminal' ? 'process' : 'process'),
  kinds: [
    { key: 'process', label: tr('処理'), icon: 'M4 7h16v10H4z', shape: 'outline', outline: 'M0 0H100V100H0Z', placeholder: tr('例: 受注を登録する'), mermaid: ['["', '"]'], puml: 'rectangle' },
    { key: 'decision', label: tr('判断'), icon: 'M12 4l9 8-9 8-9-8z', shape: 'outline', outline: 'M50 0L100 50L50 100L0 50Z', edge: 'rhombus', placeholder: tr('例: 在庫あり?'), mermaid: ['{"', '"}'], puml: 'hexagon' },
    { key: 'terminal', label: tr('端子(開始・終了)'), icon: 'M8 7h8a5 5 0 010 10H8A5 5 0 018 7z', shape: 'round', placeholder: tr('例: 開始'), mermaid: ['(["', '"])'], puml: 'storage' },
    { key: 'io', label: tr('入出力'), icon: 'M7 7h14l-4 10H3z', shape: 'outline', outline: 'M15 0H100L85 100H0Z', placeholder: tr('例: 注文を入力'), mermaid: ['[/"', '"/]'], puml: 'card' },
    { key: 'predefined', label: tr('定義済み処理'), icon: 'M4 7h16v10H4z M7 7v10 M17 7v10', shape: 'outline', outline: 'M0 0H100V100H0Z M8 0V100 M92 0V100', placeholder: tr('例: 与信チェック'), mermaid: ['[["', '"]]'], puml: 'rectangle' },
    { key: 'document', label: tr('書類'), icon: 'M4 6h16v11c-4 3-8-2-16 1z', shape: 'outline', outline: 'M0 0H100V86C75 70 50 104 0 90Z', placeholder: tr('例: 納品書'), mermaid: ['[/"', '"\\]'], puml: 'file' },
    { key: 'database', label: tr('データベース'), icon: 'M5 6c0-3 14-3 14 0v12c0 3-14 3-14 0z M5 6c0 3 14 3 14 0', shape: 'outline', outline: 'M0 14C0 -4 100 -4 100 14V86C100 104 0 104 0 86Z M0 14C0 32 100 32 100 14', placeholder: tr('例: 顧客DB'), mermaid: ['[("', '")]'], puml: 'database' },
    { key: 'manual', label: tr('手作業'), icon: 'M3 7h18l-4 10H7z', shape: 'outline', outline: 'M0 0H100L85 100H15Z', placeholder: tr('例: 目視確認'), mermaid: ['[\\"', '"/]'], puml: 'rectangle' },
    { key: 'preparation', label: tr('準備'), icon: 'M7 7h10l4 5-4 5H7l-4-5z', shape: 'outline', outline: 'M15 0H85L100 50L85 100H15L0 50Z', placeholder: tr('例: 変数を初期化'), mermaid: ['{{"', '"}}'], puml: 'hexagon' },
    { key: 'display', label: tr('表示'), icon: 'M3 12l4-5h10c5 0 5 10 0 10H7z', shape: 'outline', outline: 'M0 50L18 0H88C104 0 104 100 88 100H18Z', placeholder: tr('例: 結果を画面に表示'), mermaid: ['>"', '"]'], puml: 'queue' },
    { key: 'loopStart', label: tr('ループ始端'), icon: 'M5 19V9l3-3h8l3 3v10z', shape: 'outline', outline: 'M0 100V25L20 0H80L100 25V100Z', placeholder: tr('例: 全件を繰り返す'), mermaid: ['[/"', '"\\]'], puml: 'rectangle' },
    { key: 'loopEnd', label: tr('ループ終端'), icon: 'M5 5v10l3 3h8l3-3V5z', shape: 'outline', outline: 'M0 0H100V75L80 100H20L0 75Z', placeholder: tr('例: 繰り返しの終わり'), mermaid: ['[\\"', '"/]'], puml: 'rectangle' },
    { key: 'connector', label: tr('結合子'), icon: 'M12 6a6 6 0 100 12 6 6 0 000-12z', shape: 'outline', outline: 'M50 0A50 50 0 1 1 50 100A50 50 0 1 1 50 0Z', size: { width: 56, height: 56 }, placeholder: tr('例: A'), mermaid: ['(("', '"))'], puml: 'usecase' },
  ],
  links: [{ key: 'flow', label: tr('流れ'), head: 'open' }],
}

export const flowchartModel = boxModel(flowchartConfig)
