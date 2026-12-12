# 図の種類を追加する

図の種類(ER図・ユースケース図・クラス図・アクティビティ図・シーケンス図・配置図・状態遷移図・コンポーネント図・マインドマップなど)は、`src/diagrams/<種類>/` のフォルダにまとまっています。
新しい図は、フォルダを1つ作り、2か所に登録すれば追加できます。

## 箱と線だけの図は設定で作れる

パッケージ図・オブジェクト図・コンポジット構造図・プロファイル図・コミュニケーション図・相互作用概要図は、`src/diagrams/box/` の共通部品に「部品の種類」「線の種類」を渡す設定(`BoxConfig`)だけで作っています。保存形式・編集パネル・PlantUML / Mermaid / Markdown 出力も共通です。手本は `src/diagrams/package/def.ts`(約30行)です。

SysML の図(`src/diagrams/sysml/`)も同じ部品で作り、`boxModel` の第2引数で SysML v2 テキスト(`.sysml`)の出力を足しています。

SysML v2 の図には、ヘッダーのアイコンで開くコード編集欄(`src/ide/`)があります。図を編集するとテキストが書き直され、テキストを編集すると(エラーがなければ)図が変わります。
- `DiagramModel.code`(`diagrams/types.ts`)が、編集できるテキストの出力と、編集後のテキストを図に反映する関数(`apply`)を持ちます。`apply` を持つ種類だけ、アイコンが出ます。
- 読み取り: `sysml/parse.ts`(字句と文の木)と `sysml/read.ts`(図ごとの意味づけ)。`text.ts` が書く範囲の記法だけを読みます。
- 反映: `sysml/sync.ts`。「いまの図から書いたテキスト」と「編集後のテキスト」の**差分**だけを図に適用します。位置・大きさ・メモ、テキストに書けない線は、そのまま残ります。名前の変更は、同じ種類・同じ親の要素が1つずつ消えて増えたときに、同じ要素の改名として扱います。
- 新しい要素は、書かれた親の中(または既存の図の下)に自動配置します。構文エラーのあるテキストは図に反映せず、エディタに印を出します。未対応の記法は警告にして、図には反映しません。
- 新しい種類にコード編集を足すには、`withText`(`sysml/def.ts`)のように、`read` と `keys`(テキスト中の名前)を渡します。

## フォルダの中身

| ファイル | 役割 | React |
|---|---|---|
| `def.ts` | 図のデータ側の定義(`DiagramModel`)。名前・アイコン・メニューの見出し(`group`)・新規作成・古いファイルの補正・概要・テキスト出力・他の図への参照 | 使わない |
| `model.ts` | その図のデータ操作(作成、補正、整合性の処理など) | 使わない |
| `index.ts` | 図の画面側の定義(`DiagramKind`)。`def.ts` に画面(`lazyBoard` で必要なときに読み込む Board など)を足したもの | 使う |
| `*Board.tsx`, `flow.tsx`, `Panels.tsx` … | 画面 | 使う |

手本は `src/diagrams/class/`(クラス図)、`src/diagrams/activity/`(アクティビティ図。スイムレーンは「枠」`GraphSpec.frames`)、`src/diagrams/deployment/`(配置図。クラス図とほぼ同じ作り)、`src/diagrams/state/`(状態遷移図。複合状態は配置図と同じ「広げたノードが中を含む」仕組み)、`src/diagrams/component/`(コンポーネント図。配置図に近い作りで、提供・要求インターフェースの玉と受け口を描く)、`src/diagrams/mindmap/`(マインドマップ。親は1つ・ループなしの木にする `canConnect`)、`src/diagrams/sequence/`(シーケンス図。矢印の並び順がメッセージの順、`selfLoops`・`rfEdge` の index・`onMove` を使う)です。箱を矢印でつなぐ図なら、`*Board.tsx` は `board/GraphBoard.tsx` に `GraphSpec`(箱・矢印の作り方、追加アイコン、編集パネル)を渡すだけで、50行ほどで済みます。ユースケース図(`usecase/`)と同じ作りで、データが図の中に収まっているため最小です。

データ側(`def.ts`・`model.ts`)は React を使わないので、ファイルの読み書きやテストから、画面なしで使えます。

## 追加の手順

1. **保存形式**: `src/types.ts` に図の型を足し、`Diagram` の union に1行加えます。
   `DiagramBase` を継承すると、`id`・`name`・`notes`(メモ)を最初から持ちます。
2. **データ側**: `src/diagrams/<種類>/def.ts` で `DiagramModel` を作り、`src/diagrams/models.ts` の `MODELS` に加えます。`group` が「図を追加」メニューの見出しです。
3. **画面側**: `src/diagrams/<種類>/index.ts` で `DiagramKind` を作り(Board は `lazyBoard(() => import('./XxxBoard').then((m) => m.XxxBoard))`)、`src/diagrams/index.ts` の `KIND_LIST` に加えます(並び順が見出しの中の順)。
4. **翻訳**: 画面の文言は `tr('日本語')` で書き、`src/locales/en.ts` と `zh.ts` に訳を足します(抜けは `src/i18n.test.ts` が見つけます)。
5. **確認**: `npx vitest run`。`src/diagrams/kinds.test.ts` が、登録されたすべての図に同じ確認をかけます(作成→保存→読み込みで変わらない、型と名前だけの古いデータを補正できる、出力が失敗しない、PlantUML か Mermaid を出せる)。紹介ページの「N種類」が図の数と合っているかも確認するので、`site/` の記載も直します。

## 全図共通の部品(`src/board/`)

| 部品 | 内容 |
|---|---|
| `notes.tsx` / `noteData.ts` | メモ(データの補正、ノード、点線、文字サイズ・色の吹き出し、編集操作 `useNoteActions`) |
| `useBoard.ts` | 画面の土台: ノードの変更の振り分け(`splitNodeChanges`)、大きさの記録(`useMeasured`)、複数選択とその吹き出し(`useGroupSelection`)、吹き出しの位置と、キーで選んだノードを画面内に出してフォーカスする処理(`useStage` の `center`・`reveal`・`nodeCenter`)、アイコンの吹き出しの開閉(`useQuick`)、シェルに渡す操作の登録(`useBoardApi`)、ダブルタップの判定(`useDoubleTap`)、格子(`GRID`・`snap`)、図の編集(`useDiagramEdit`)、指・ペンのタップ検出(`usePaneTap`) |
| `flowDefaults.tsx` | React Flow の共通設定(`FLOW_DEFAULTS`)、図に戻ったときの表示位置(`viewportProps`)、背景とズームボタン(`FlowBackdrop`) |
| `keys.ts` | 全図共通のキー: Enter で編集、Tab / Shift+Tab で次・前のオブジェクト(`useBoardKeys`)。入力中かどうか(`isTyping`)、吹き出し・ダイアログが開いているか(`inDialog`)の判定もここに集める |
| `ItemPicker.tsx` / `pickSort.tsx` | 右上の 🔍(既存から選んで追加・探す。Shift+Space)と ＋(新規追加。Alt+Enter)、並び順の切り替え |
| `GraphBoard.tsx` | 「箱を矢印でつなぐ」図(ER図・ユースケース図以外のほとんど)の画面全体。選択・移動・追加・矢印・メモ・編集パネルを持ち、図ごとの違いは `GraphSpec` で渡す(`graphBoard(spec)`) |
| `IconBar.tsx` | アイコンの吹き出し。各アイコンに番号(1〜9, 0)が付き、数字キーで実行できる。閉じるアイコンはない(何もない所を押すと閉じる) |
| `src/ui.tsx` | 編集パネルの部品(`Bubble` 中央の編集枠、`Header`、`Confirm`) |
| `selection.ts` | 範囲選択・複数選択 |
| `noteText.tsx` | メモ入力中の文字化け対策 |
| `text.ts` | テキスト出力の共通処理 |
| `containment.ts` | 枠が中の部品を持つ図(配置図・状態遷移図など)の判定。部品がどの枠の中にあるか(`containerOf`)、枠の重なり順(`containerLayer`) |
| `DiagramLinkField.tsx` | 他の図を指す選択欄と「開く」ボタン |
| `BoardFrame.tsx` | 画面の読み込み中・失敗時の枠 |

画像・PDF の書き出し(`src/exportImage.ts`)は、どの図でも自動で使えます。

## キー(ファンクションキー・ショートカット)を足す

アプリ全体で効くキーは `src/shortcuts.ts` の `SHORTCUTS` に1行で定義します。F1 のヘルプパネル(`HelpDialog.tsx`)は、この一覧から自動で作られるので、足したキーはすぐヘルプに出ます。

1. `SHORTCUTS` に `{ id, label, group, keys }` を足す。`keys` は `{ key: 'F4' }`、`{ key: 'k', ctrl: true }` のように書く(Ctrl・Shift・Alt は、書いたとおりのときだけ一致する)。入力欄で文字を打っている最中も効かせるなら `typing: true`(ファンクションキーは付ける)。
2. `App.tsx` の `handlers` に、同じ `id` の処理を足す。処理が `false` を返すと、そのキーは何もせず、ブラウザの標準の動きに任せる(いま使えないときなど)。
3. 文言は `tr('日本語')` で書き、`locales/en.ts`・`zh.ts` に訳を足す。

図の上で、その図の Board が自分で受けるキー(Tab、Enter、数字キーなど)は、処理を持たない行(`keys` に文字列だけ)として足すと、ヘルプにだけ出ます。`shortcuts.test.ts` が、id の重複と、同じキーの二重定義を見つけます。Mac では F1〜F12 が標準で画面の明るさなどに割り当てられているので、`fn` を押すか、システム設定で「標準のファンクションキーとして使用」を入れる必要があります。

## 全図で揃える動き

新しい図も、次の動きを揃えます。`GraphBoard` で作る図は、何もしなくてもすべて揃います。独自の Board(ER図・ユースケース図)も、`useBoard.ts`・`keys.ts`・`flowDefaults.tsx` の同じ部品を使っています。独自の Board を新しく作るときも、これらを使ってください。

| 操作 | 動き | 図の側でやること |
|---|---|---|
| クリック / タップ | 選ぶと、アイコンの吹き出し(`IconBar`)が出る。何もない所を押すと閉じる | — |
| ダブルクリック | 編集パネル。空いている所では新規追加のアイコン | — |
| Enter / Tab / Shift+Tab | 選んだものを編集 / 次・前のオブジェクトを選ぶ(画面外なら画面内に出し、矢印キーで動かせるようフォーカスする) | `useBoardKeys` と `stage.reveal` |
| Shift+Space / Alt+Enter | 既存から選んで追加 / 新規追加のパネル | `apiRef` に `openPicker` / `openAdd` を載せる |
| F1 | ヘルプ(キーの一覧) | アプリ全体で受ける。一覧は `shortcuts.ts` から自動で作られる |
| F7 / Ctrl+Space | 図の一覧(もう一度で閉じる)。Mac は Ctrl+Space が入力方法の切り替えに使われるので F7 | アプリ全体(`App.tsx`)で受けるので、図の側では何もしない |
| F3 | 選んだもの(何も選んでいなければ図そのもの)の Markdown 欄 |
| F2 | 選んだものを編集(Enter と同じ。アイコンの吹き出しが開いているときは、その「編集」) | 選んだものの id を `DocContext` に渡す |
| 数字キー | 吹き出しのアイコンを実行(色パネルでは色) | `IconBar` を使う |
| 色・Markdown | オブジェクトの id(`data-obj`)で `styles`・`docs` に持つ。オブジェクトを消すと自動で消える(`src/prune.ts`) | 色を付ける部分に `data-obj` を付ける |

メモは、ノードの一覧に `noteNode(...)` を加え、`nodeTypes` に `note: NoteNode` を登録し、点線の端は `NoteLinkPath` で描きます。
メモの点線の対象は、その図のノードまたは線の id です。対象が消えたら `pruneNotes` で外します。

## 他の図を指す

別の図や、別の図の中の部品を指すときは、`DiagramLink`(図の id と、必要なら部品の id)で持ちます。名前は持たないので、名前を変えても追従します。

`DiagramModel` に次を足すと、`src/diagrams/links.ts` が残りを面倒みます(図を消すと参照を外す、消す前に参照元を知らせる、開いたときに切れた参照を外す)。

- `links`: その図が持つ参照の一覧
- `dropLinks`: 切れた参照を外した図を返す
- `elements`: 他の図から指せる部品の一覧(指される側)

## 保存形式を変えるとき

保存済みのデータの形が変わる場合は、`src/project.ts` の `SCHEMA` を1つ上げ、`STEPS` に古い形から新しい形へ直す処理を足します。
ファイルを開くと、保存時の版より新しい処理が順番に適用されます。
足りない項目を補うだけなら、各図の `normalize` で対応できます。

新しい版で作ったデータを古いアプリが壊さないよう、`SCHEMA` が自分より新しいデータや知らない種類の図を含むデータは開きません(`isFromNewerApp`)。ファイルは更新を促すメッセージを出し、保存領域のものは一覧から外して上書きされないようにします。図の種類を足すだけなら `SCHEMA` は上げなくてかまいません。
