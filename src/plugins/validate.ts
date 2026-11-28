import { API_VERSION, PERMISSIONS, TARGETS, type ImportColumn, type ImportTable, type ImportResult, type PluginOption, type PluginPackage, type PluginPermission, type PluginResult, type PluginTarget } from './types'
import { tr } from '../i18n'

const ID = /^[a-z0-9][a-z0-9._-]{2,79}$/i
const ACTION_ID = /^[\w.-]{1,40}$/
const ICON = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s-]{0,600}$/
export const MAX_CODE = 500_000
export const MAX_RESULT = 20_000_000

const str = (v: unknown, max: number, what: string, required = true) => {
  if (v === undefined && !required) return undefined
  if (typeof v !== 'string' || (required && !v.trim()) || v.length > max) throw new Error(tr('{what} が正しくありません', { what }))
  return v
}

// Checks a parsed plugin file and returns it in a known shape. Throws a message meant for the user.
export function parsePackage(raw: unknown): PluginPackage {
  if (!raw || typeof raw !== 'object') throw new Error(tr('プラグインのファイルではありません'))
  const r = raw as Record<string, unknown>
  const id = str(r.id, 80, 'id')!
  if (!ID.test(id)) throw new Error(tr('id は英数字と . _ - の3〜80文字にしてください'))
  if (r.apiVersion !== API_VERSION) throw new Error(tr('apiVersion {API_VERSION} のプラグインだけ使えます', { API_VERSION }))
  const permissions = (Array.isArray(r.permissions) ? r.permissions : []) as unknown[]
  for (const p of permissions) if (!PERMISSIONS.includes(p as PluginPermission)) throw new Error(tr('未対応の権限です: {n}', { n: String(p) }))
  if (!Array.isArray(r.contributes) || r.contributes.length === 0 || r.contributes.length > 20) throw new Error(tr('contributes に1〜20個のアクションを書いてください'))
  const seen = new Set<string>()
  const contributes = r.contributes.map((c: unknown) => {
    const a = (c ?? {}) as Record<string, unknown>
    if (!TARGETS.includes(a.target as PluginTarget)) throw new Error(tr('未対応の target です: {n}({n2})', { n: String(a.target), n2: TARGETS.join(' / ') }))
    const aid = str(a.id, 40, tr('アクションの id'))!
    if (!ACTION_ID.test(aid) || seen.has(aid)) throw new Error(tr('アクションの id が重複か不正です: {aid}', { aid }))
    seen.add(aid)
    const icon = str(a.icon, 600, 'icon', false)
    if (icon !== undefined && !ICON.test(icon)) throw new Error(tr('icon は SVG の path データで書いてください'))
    let file: { accept: string; as?: 'project' } | undefined
    if (a.file !== undefined) {
      const f = (a.file ?? {}) as Record<string, unknown>
      const accept = str(f.accept, 100, 'file.accept')!
      if (!/^[\w.,/*+-]+$/.test(accept)) throw new Error(tr('file.accept は ".sql,.txt" のように書いてください'))
      if (f.as !== undefined && f.as !== 'project') throw new Error(tr('file.as は "project" だけ指定できます'))
      file = { accept, ...(f.as === 'project' ? { as: 'project' as const } : {}) }
    }
    if (a.scope !== undefined && (a.scope !== 'project' || a.target !== 'diagram')) throw new Error(tr('scope は、target が diagram のときだけ "project" を指定できます'))
    let options: PluginOption[] | undefined
    if (a.options !== undefined) {
      if (!Array.isArray(a.options) || a.options.length > 6) throw new Error(tr('options は6個までの配列で書いてください'))
      const ids = new Set<string>()
      options = a.options.map((x: unknown) => {
        const o = (x ?? {}) as Record<string, unknown>
        const oid = str(o.id, 40, tr('オプションの id'))!
        if (!ACTION_ID.test(oid) || ids.has(oid)) throw new Error(tr('オプションの id が重複か不正です: {oid}', { oid }))
        ids.add(oid)
        if (!Array.isArray(o.choices) || o.choices.length < 1 || o.choices.length > 12) throw new Error(tr('オプションの choices は1〜12個で書いてください'))
        const choices = o.choices.map((y: unknown) => {
          const c = (y ?? {}) as Record<string, unknown>
          return { value: str(c.value, 40, tr('choices の value'))!, label: str(c.label, 40, tr('choices の label'))! }
        })
        return { id: oid, label: str(o.label, 30, tr('オプションの label'))!, choices }
      })
    }
    const timeout = a.timeout
    if (timeout !== undefined && (typeof timeout !== 'number' || !Number.isInteger(timeout) || timeout < 1 || timeout > 600)) throw new Error(tr('timeout は1〜600(秒)の整数にしてください'))
    return { target: a.target as PluginTarget, id: aid, label: str(a.label, 30, 'label')!, icon, ...(a.scope === 'project' ? { scope: 'project' as const } : {}), ...(file ? { file } : {}), ...(options ? { options } : {}), ...(timeout ? { timeout } : {}) }
  })
  const code = str(r.code, MAX_CODE, 'code')!
  return {
    id,
    name: str(r.name, 60, 'name')!,
    version: str(r.version, 30, 'version')!,
    apiVersion: API_VERSION,
    description: str(r.description, 300, 'description', false),
    author: str(r.author, 80, 'author', false),
    permissions: permissions as PluginPermission[],
    contributes,
    code,
  }
}

// Checks what the plugin code returned.
export function parseResult(raw: unknown): PluginResult {
  const r = (raw ?? {}) as Record<string, unknown>
  const size = (s: unknown) => typeof s === 'string' && s.length <= MAX_RESULT
  if (r.type === 'text' && size(r.text))
    return {
      type: 'text',
      text: r.text as string,
      title: typeof r.title === 'string' ? r.title.slice(0, 80) : undefined,
      language: typeof r.language === 'string' ? r.language.slice(0, 20) : undefined,
      filename: typeof r.filename === 'string' ? r.filename.slice(0, 120) : undefined,
      ...(Array.isArray(r.notes) ? { notes: r.notes.filter((n): n is string => typeof n === 'string').slice(0, 2000).map((n) => n.slice(0, 300)) } : {}),
    }
  if (r.type === 'file' && typeof r.filename === 'string' && typeof r.mime === 'string' && (size(r.text) || (size(r.base64) && /^[A-Za-z0-9+/]*={0,2}$/.test(r.base64 as string))))
    return {
      type: 'file',
      filename: r.filename.slice(0, 120),
      mime: r.mime.slice(0, 80),
      ...(typeof r.text === 'string' ? { text: r.text } : { base64: r.base64 as string }),
      ...(typeof r.summary === 'string' ? { summary: r.summary.slice(0, 200) } : {}),
    }
  if (r.type === 'import') return parseImport(r)
  throw new Error(tr('プラグインの返す結果が正しくありません({ type: "text", text } か { type: "file", filename, mime, text か base64 } か { type: "import", tables, schemas })'))
}

const s = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '')

// Cleans what an import plugin returned into plain, bounded data.
function parseImport(r: Record<string, unknown>): ImportResult {
  if (!Array.isArray(r.tables) || r.tables.length > 20_000) throw new Error(tr('取り込み結果の tables が正しくありません(最大20000件)'))
  const tables = r.tables.map((x: unknown): ImportTable => {
    const t = (x ?? {}) as Record<string, unknown>
    if (typeof t.name !== 'string' || !t.name || !Array.isArray(t.columns) || t.columns.length > 3000) throw new Error(tr('取り込み結果のテーブルが正しくありません'))
    const columns = t.columns.map((y: unknown): ImportColumn => {
      const c = (y ?? {}) as Record<string, unknown>
      return {
        name: s(c.name),
        type: s(c.type, 60),
        length: s(c.length, 20),
        notNull: c.notNull === true,
        pk: c.pk === true,
        comment: s(c.comment, 2000),
        ...(typeof c.default === 'string' && c.default ? { default: c.default.slice(0, 500) } : {}),
        ...(c.unique === true ? { unique: true } : {}),
        ...(c.identity === true ? { identity: true } : {}),
        ...(typeof c.check === 'string' && c.check ? { check: c.check.slice(0, 500) } : {}),
      }
    })
    return {
      schema: s(t.schema),
      name: s(t.name),
      kind: t.kind === 'view' ? 'view' : 'table',
      comment: s(t.comment, 2000),
      columns,
      foreignKeys: (Array.isArray(t.foreignKeys) ? t.foreignKeys : []).slice(0, 1000).flatMap((k: unknown) => {
        const f = (k ?? {}) as Record<string, any>
        const list = (x: unknown) => (Array.isArray(x) ? x.map((n) => s(n)).filter(Boolean).slice(0, 32) : [])
        const cols = list(f.columns)
        const refCols = list(f.ref?.columns)
        if (!cols.length || !s(f.ref?.table) || cols.length !== refCols.length) return []
        return [{ name: s(f.name), columns: cols, ref: { schema: s(f.ref.schema), table: s(f.ref.table), columns: refCols }, onDelete: s(f.onDelete, 20), onUpdate: s(f.onUpdate, 20) }]
      }),
      indexes: (Array.isArray(t.indexes) ? t.indexes : []).slice(0, 2000).flatMap((x: unknown) => {
        const i = (x ?? {}) as Record<string, any>
        const cols = Array.isArray(i.columns) ? i.columns.map((n: unknown) => s(n)).filter(Boolean).slice(0, 32) : []
        return cols.length ? [{ name: s(i.name), unique: i.unique === true, columns: cols }] : []
      }),
      ...(typeof t.partitionOf === 'string' ? { partitionOf: s(t.partitionOf, 400) } : {}),
    }
  })
  // A sequence is an entity like a table: it arrives as a table of kind 'sequence' with no columns.
  if (Array.isArray(r.sequences))
    for (const x of r.sequences.slice(0, 20000)) {
      const q = (x ?? {}) as Record<string, any>
      if (typeof q.name !== 'string' || !q.name) continue
      const num = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v).trim().slice(0, 24) : '')
      const o = q.ownedBy as Record<string, unknown> | undefined
      tables.push({
        schema: s(q.schema, 200),
        name: s(q.name, 200),
        kind: 'sequence',
        comment: s(q.comment, 2000),
        columns: [],
        sequence: {
          type: s(q.type, 20),
          start: num(q.start),
          increment: num(q.increment),
          min: num(q.min),
          max: num(q.max),
          cache: num(q.cache),
          cycle: q.cycle === true,
          ...(o && typeof o.table === 'string' && typeof o.column === 'string' ? { ownedBy: { schema: s(o.schema, 200), table: s(o.table, 200), column: s(o.column, 200) } } : {}),
        },
      })
    }
  const schemas = Array.isArray(r.schemas) ? r.schemas.map((x) => s(x)).filter(Boolean).slice(0, 1000) : [...new Set(tables.map((t) => t.schema))]
  return { type: 'import', title: typeof r.title === 'string' ? r.title.slice(0, 80) : undefined, tables, schemas }
}
