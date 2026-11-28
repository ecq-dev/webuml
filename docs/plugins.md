# WebUML プラグインの作り方(API v1)

プラグインは、1つの JSON ファイル(`*.webuml-plugin.json`)です。メニューの「プラグインマーケットストア」から、一覧で選ぶか、URL かファイルで追加します。
アプリはプラグインを内蔵せず、すべてマーケットストア(`public/plugins/marketstore.json`)から入れます。公式のプラグインは `src/plugins/builtin/` のコードと `manifests.json` から `npm run plugins`(`npm run build` でも実行)で `public/plugins/*.webuml-plugin.json` に書き出します。

見本: `src/plugins/builtin/migration-sql.js`(改修前後の差分から、DB差分反映SQLを作る。options / file.as / notes の見本)、`src/plugins/builtin/import-postgres.js`(pg_dump の取り込み。file / progress / import の見本)、`public/plugins/markdown-table.webuml-plugin.json`(テーブル定義を Markdown の表にする)、`src/plugins/builtin/ddl-postgres.js`(PostgreSQL の DDL)。

## ファイルの形

```json
{
  "id": "com.example.my-plugin",
  "name": "名前",
  "version": "1.0.0",
  "apiVersion": 1,
  "author": "作者",
  "description": "説明",
  "permissions": [],
  "contributes": [
    { "target": "entity", "id": "run", "label": "ボタンの名前", "icon": "M3 4h18v16H3z" }
  ],
  "code": "function run(input) { return { type: 'text', text: '...' } }"
}
```

- `id`: 英数字と `. _ -`(3〜80文字)。同じ id を入れ直すと更新になります。
- `apiVersion`: 1 だけ。
- `contributes[].target`: アイコンを出す対象。`entity`(テーブル。複数選択でもまとめて渡る)、`column`(カラム)、`diagram`(開いている ER 図: ツール吹き出しに出る)、`project`(プロジェクト全体: ツール吹き出しに出る)、`system`(システム全体: ヘッダーの、図の一覧アイコンの左側にアイコンが出る。DBの取り込みなど)。
- `icon`: SVG の path データ(24×24)。省略すると、パズルのアイコン。
- `file`(任意。`{ "accept": ".sql,.txt" }`): 押すとファイルを選ぶ画面が開き、選んだファイルが `input.file`(File)で渡ります。大きなファイルは `file.stream()` で少しずつ読めます。
- `file.as`(任意): `"project"` にすると、選んだ `.webuml` ファイルをアプリが読み込み、今のプロジェクトと同じ形で `input.before`(`{ project: { name }, entities, sequences }`)として渡します(`input.file` は渡りません)。改修前後の比較などに使います。`target: "project"` の `file` / `options` は、実行前に確認の画面(ファイル選択と選択肢)が開きます。
- `options`(任意): 実行前に選んでもらう項目。`[{ "id": "db", "label": "DB種別", "choices": [{ "value": "postgresql", "label": "PostgreSQL" }] }]`(6項目まで、各12択まで)。選んだ値は `input.options`(`{ db: 'postgresql' }`)で渡り、前回の選択は覚えられます。
- `scope`(任意): `target: "diagram"` のアイコン(ER図のヘッダー)に、`"project"` を付けると、図ではなくプロジェクト全体を対象にします(`input.target` は `project`、`entities` と `sequences` は全部)。
- `timeout`(任意): 実行してよい秒数。既定は10、最大600。
- `permissions`: `"network"` を書くと、通信できます(インストール時にユーザーが許可したときだけ)。省略すると通信できません。

## コード

`code` は、グローバルな関数 `run(input)` を定義する JavaScript です(`async` 可)。Web Worker の中で動くので、画面(DOM)も、WebUML のデータもさわれません。10秒で止められます。

### input

```
{
  apiVersion: 1,
  action: 'run',                  // 押されたアクションの id
  target: 'entity',
  project: { name },
  diagram: { id, name, type } | null,
  entities: [PublicEntity],       // 選択されたテーブル。diagram / project では全テーブル
  entity: PublicEntity,           // entities[0]
  before?: { project, entities, sequences },  // file.as: 'project' のとき: 選んだ .webuml
  options?: { [id]: value },      // options を宣言したとき
  column: PublicColumn            // target が column のとき
}
PublicEntity = { id, kind: 'table'|'view', schema, logicalName, physicalName, comment, columns: [PublicColumn], foreignKeys: [PublicForeignKey], indexes: [{ id, name, unique, columns: [物理名] }], relations: [PublicRelation] }
PublicSequence = { id, schema, name, type, start, increment, min, max, cache, cycle, comment, ownedBy?: { schema, table, column } }  // 数値は文字列。'' はDB既定
`input.sequences`: プロジェクト内のシーケンス(アプリ内ではテーブル/VIEWと同じ部品=`kind: 'sequence'`)。project/system は全部、それ以外は選択/配置したシーケンスと、対象テーブルが使うもの(nextval() の既定値か所有)。`input.entities` はテーブルとVIEWだけ
PublicForeignKey = { id, name, columns: [物理名], ref: { schema, table, columns: [物理名] }, onDelete, onUpdate, identifying }  // onDelete/onUpdate: '' | CASCADE | SET NULL | SET DEFAULT | RESTRICT | NO ACTION
PublicColumn = { id, logicalName, physicalName, type, length, pk, fk, notNull, unique, identity, default, check, comment, ref?: { schema, table, column } }  // ref: FKの参照先(複合キーでは対応するカラム)。複合は foreignKeys を使う
PublicRelation = { id, from: {id, physicalName, logicalName}, to: {…}, type: '1-1'|'1-n'|'n-1'|'n-n', fromKind, toKind, label }
```
`fromKind` / `toKind` は `one` / `zero-one` / `one-many` / `many`。`relations` は、開いている図の、そのテーブルにつながる線です。型定義は `src/plugins/types.ts`。

### 戻り値

- `{ type: 'text', text, title?, language?, filename?, notes? }`: 吹き出しに表示。`notes`(文字列の配列)は、本文の上に一覧で出ます(先頭が「＋」「－」「⚠」だと緑・赤・黄の色が付きます。差分の概要などに)。「コピー」「ダウンロード」付き。
- `{ type: 'file', filename, mime, text }`: ダウンロード用のファイル(中身は文字列)。
- `{ type: 'import', title?, schemas, tables, sequences? }`: DBの定義の取り込み。アプリが差分(新規/変更/削除候補)を見せ、ユーザーが選んだものだけ反映します。`tables` の要素は `{ schema, name, kind: 'table'|'view', comment, columns: [{ name, type, length, notNull, pk, unique?, identity?, default?, check?, comment }], foreignKeys?: [{ name, columns, ref: {schema, table, columns}, onDelete, onUpdate }], indexes?: [{ name, unique, columns }], partitionOf? }`。`sequences` の要素は `{ schema, name, type, start, increment, min, max, cache, cycle, comment, ownedBy? }`。`schemas` は、そのソースに含まれるスキーマ名(ここにないテーブルは「削除候補」にしません)。
- 実行中は、グローバル関数 `progress(0〜1)` で進み具合を表示できます。
- 例外を投げると、エラーとして表示されます。

プラグインは、データを直接書き換えられません(変更案を返す仕組みは、次の版で追加予定)。

## 配布

- URL で配る場合、配布元が CORS(`Access-Control-Allow-Origin`)を許可している必要があります(GitHub の raw などは可)。
- 開発中は、`http://localhost:…/xxx.webuml-plugin.json` を指定して、「更新を確認」で読み直せます。
- ファイルで配る場合は、「ファイルから追加」に渡すだけです(オフラインでも可)。

## マーケットストアへの登録

`public/plugins/marketstore.json`(公開先: `https://www.ecq.jp/webuml/app/plugins/marketstore.json`)に一覧があります。プラグインのファイルも、同じ `plugins/` フォルダに置きます。

```json
{ "name": "…", "plugins": [ { "id", "name", "version", "author", "description", "targets": ["entity"], "file": "xxx.webuml-plugin.json" } ] }
```
`file` は marketstore.json からの相対パス(絶対URLも可)。版を上げるときは、プラグイン本体と一覧の `version` を揃えます。
