# WebUML

ER図・クラス図・シーケンス図・マインドマップなど、**28種類の図**を描く、ブラウザの図エディタです。AIと一緒に設計を進め、世界標準の図で「見える化」します。

- **使う(インストール不要)**: https://www.ecq.jp/webuml/app/
- **紹介ページ**: https://www.ecq.jp/webuml/
- **Chrome 拡張機能**: [Chrome ウェブストア](https://chromewebstore.google.com/detail/webuml/mdfangbmaioiahklnjoocofnbppbjfkf)

*WebUML is a browser-based diagram editor with 28 diagram types (ER, class, sequence, mind map and more). Your data stays in your browser; server sync and AI chat are optional.*

## ER図: PK・FK・関係を、そのまま

テーブルとカラム(PK / FK / UQ / NOT NULL / AI)、リレーション(1対1・1対N・N対M)を描けます。論理名・物理名の切り替え、カラムごとの色、メモ、PostgreSQL の `pg_dump` からの取り込み、DDL とテーブル定義書(Excel)の出力に対応します。つまみから別のテーブルへ線を引くと、関係ができます。FK キーは、カラムの対応を選んで設定できます。

![ER図](docs/img/er.jpg)

## 28種類の図

データ設計、クラス設計、処理の流れ、システム構造など、設計の場面に合わせて、図の種類を選べます。UML・SysML・業務設計用の図(ER図、業務フロー図など)・マインドマップがあります。

| クラス図 | シーケンス図 |
| --- | --- |
| ![クラス図](docs/img/class.jpg) | ![シーケンス図](docs/img/sequence.jpg) |

| ユースケース図 | システム構成図 |
| --- | --- |
| ![ユースケース図](docs/img/usecase.jpg) | ![システム構成図](docs/img/network.jpg) |

| マインドマップ | AIと一緒に設計 |
| --- | --- |
| ![マインドマップ](docs/img/mindmap.jpg) | ![AIチャット](docs/img/ai.jpg) |

## 特長

- **とにかく使いやすい**: 部品を1回選ぶと、よく使う操作がアイコンで出ます。数字キーでも実行できます(1 編集・2 色・3 複製・4 削除・5 メモ)。ダブルクリックで編集、つまみから別の部品へ引けば線がつながります。どの図も同じ操作です。
- **色と詳細を、1つずつ**: どの部品にも色を付けられます。部品ごと・図ごとに、Markdown で詳細設計を書けます(F2)。
- **図をまたいで、同じものを使う**: ER図のテーブルやクラス図のクラスは、複数の図に置けます。1つを直せば、置いたすべての図に反映されます。
- **AI と一緒に設計**: ご自身の API キーで、アプリの中から、会話しながら図を描けます。キーは、ブラウザの中にだけ保存されます。
- **ローカルなら、データは端末の中だけ**: 作った図は、ブラウザの中にだけ保存されます。外部へ送信せず、アカウント登録も不要です。オフラインでも使えます。
- **コミットとブランチ**: 変更をコミットして、履歴から戻せます。別案をブランチに切り出して、マージで取り込めます(端末内だけでも使えます)。
- **多彩な出力**: PNG・SVG・PDF の画像、PlantUML・Mermaid・SysML v2・Markdown のテキスト、Excel、DDL に書き出せます。
- **プロジェクトは JSON ファイル**: 保存形式はテキスト(`.webuml`)です。Git で管理しやすく、差分も確認できます。
- **PC・iPad・タッチ操作に最適化**、**日本語・English・中文に対応**、**PWA としてインストール可能**。

## 開発 (Development)

React 19 + TypeScript + Vite + @xyflow/react。

```sh
npm install
npm run dev        # 開発サーバー(http://localhost:5173/)
npm test           # テスト
npm run build      # 本番ビルド(dist/)
```

サーバー(共有・同期用)と管理画面は、このリポジトリには含みません。アプリは、サーバーなしでも、すべて動きます。

## ライセンス (License)

- 未改修のままアプリとして利用する場合: 個人利用・法人(業務)利用ともに無料です(再配布・販売は禁止)。
- ソースコードの改修(改造): 個人・非営利目的に限り可能です。改修したものの業務利用・商用利用・販売は禁止です。
- 詳細は [LICENSE](./LICENSE) を参照してください。オープンソースではありません。

© 2026 ECQ.JP. All Rights Reserved.
