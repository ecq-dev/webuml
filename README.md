# WebUML

ER図・クラス図・マインドマップなど28種類の図を描く、ブラウザの図エディタです。データは、ブラウザの中に保存されます(サーバー保存・AIチャットは任意)。PlantUML・Mermaid・SysML v2 などに書き出せます。

- 使う(インストール不要): https://www.ecq.jp/webuml/app/
- 紹介ページ: https://www.ecq.jp/webuml/
- Chrome 拡張機能: [Chrome ウェブストア](https://chromewebstore.google.com/detail/webuml/mdfangbmaioiahklnjoocofnbppbjfkf)

WebUML is a browser-based diagram editor (ER, class, mind map and 25 more types). Your data stays in your browser; server sync and AI chat are optional.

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
