// プラグインの配布ファイルを作る: src/plugins/builtin/ の manifests.json とコードから、
// public/plugins/<名前>.webuml-plugin.json と、マーケットストアの一覧(marketstore.json)を更新する。
// アプリは内蔵のプラグインを持たず、すべてここで作ったファイルをマーケットストアから入れる。
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const src = join(root, 'src/plugins/builtin')
const out = join(root, 'public/plugins')
const manifests = JSON.parse(readFileSync(join(src, 'manifests.json'), 'utf-8'))

const store = JSON.parse(readFileSync(join(out, 'marketstore.json'), 'utf-8'))
const ids = new Set(manifests.map((m) => m.manifest.id))
const entries = []
for (const { file, slug, manifest } of manifests) {
  const pkg = { ...manifest, code: readFileSync(join(src, file), 'utf-8') }
  const name = `${slug}.webuml-plugin.json`
  writeFileSync(join(out, name), JSON.stringify(pkg, null, 2) + '\n')
  entries.push({
    id: manifest.id,
    name: manifest.name,
    version: manifest.version,
    author: manifest.author,
    description: manifest.description,
    targets: [...new Set(manifest.contributes.map((a) => a.target))],
    file: name,
  })
}
// 手書きのプラグイン(Markdown など)は、そのまま残す
store.plugins = [...entries, ...store.plugins.filter((p) => !ids.has(p.id))]
writeFileSync(join(out, 'marketstore.json'), JSON.stringify(store, null, 2) + '\n')
console.log(`plugins: ${entries.length} 件を書き出しました`)
