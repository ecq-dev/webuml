import { classContentOf } from '../diagrams/class/shared'
import { modelOf } from '../diagrams/models'
import { docName } from '../docs/docs'
import { tr } from '../i18n'
import type { Column, Diagram, Entity, Project } from '../types'

// What changed in a design between two states of a project (two versions, or a version and now): objects are matched by id, so a renamed
// table or use case is a change and not a removal plus an addition. The result is read by a person (the app) and by an AI (MCP).

export type Area = 'table' | 'actor' | 'usecase' | 'class' | 'diagram' | 'doc' | 'note' | 'rules' | 'project'
export type Kind = 'added' | 'removed' | 'changed'
export interface Change {
  kind: Kind
  area: Area
  name: string
  // For a doc or a diagram-level line: the diagram it belongs to.
  diagram?: string
  // What changed, one line each ("type: INT -> BIGINT", "+ new line", "- old line").
  details: string[]
  // The id of the object (a table, a use case...), for the hints.
  id?: string
}
export interface ProjectDiff {
  changes: Change[]
}

const LINE_CAP = 30
const nonEmpty = (s: string) => s.split('\n').map((l) => l.trimEnd()).filter((l) => l.trim())

// Lines only in `a` and only in `b`; a line counts as many times as it occurs, and order is ignored (enough to tell what was added or taken away).
export function lineDiff(a: string, b: string): { removed: string[]; added: string[] } {
  const count = new Map<string, number>()
  for (const l of nonEmpty(a)) count.set(l, (count.get(l) ?? 0) + 1)
  const added: string[] = []
  for (const l of nonEmpty(b)) {
    const n = count.get(l) ?? 0
    if (n > 0) count.set(l, n - 1)
    else added.push(l)
  }
  const removed: string[] = []
  for (const [l, n] of count) for (let i = 0; i < n; i++) removed.push(l)
  return { removed, added }
}

const capped = (lines: string[], sign: '+' | '-'): string[] => {
  const shown = lines.slice(0, LINE_CAP).map((l) => `${sign} ${l.trim()}`)
  return lines.length > LINE_CAP ? [...shown, `${sign} … (${tr('ほか{n}行', { n: lines.length - LINE_CAP })})`] : shown
}
const linesChange = (a: string, b: string): string[] => {
  const d = lineDiff(a, b)
  return [...capped(d.removed, '-'), ...capped(d.added, '+')]
}

const byId = <T extends { id: string }>(xs: T[]) => new Map(xs.map((x) => [x.id, x]))
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

// "field: before -> after" for the fields of `fields` that differ.
function fieldChanges<T extends object>(a: T, b: T, fields: { key: keyof T; label: string }[]): string[] {
  const out: string[] = []
  for (const { key, label } of fields) {
    const x = a[key] ?? ''
    const y = b[key] ?? ''
    if (!same(x, y)) out.push(`${label}: ${String(x) === '' ? '(' + tr('なし') + ')' : String(x)} -> ${String(y) === '' ? '(' + tr('なし') + ')' : String(y)}`)
  }
  return out
}

// ---------- tables ----------

const colLabel = (c: Column) => `${c.physicalName || c.logicalName}${c.logicalName && c.physicalName ? `(${c.logicalName})` : ''}`
const colType = (c: Column) => `${c.type}${c.length ? `(${c.length})` : ''}`
const COLUMN_FIELDS: { key: keyof Column; label: string }[] = [
  { key: 'physicalName', label: tr('物理名') },
  { key: 'logicalName', label: tr('論理名') },
  { key: 'type', label: tr('型') },
  { key: 'length', label: tr('長さ') },
  { key: 'pk', label: 'PK' },
  { key: 'notNull', label: 'NOT NULL' },
  { key: 'unique', label: 'UNIQUE' },
  { key: 'identity', label: 'IDENTITY' },
  { key: 'default', label: 'DEFAULT' },
  { key: 'check', label: 'CHECK' },
  { key: 'comment', label: tr('コメント') },
]

const fkText = (e: Entity, f: NonNullable<Entity['foreignKeys']>[number]) => {
  const names = f.columns.map((id) => e.columns.find((c) => c.id === id)?.physicalName ?? id)
  return `FK(${names.join(', ')}) -> ${f.ref.table}(${f.ref.columns.join(', ')})${f.onDelete ? ` ON DELETE ${f.onDelete}` : ''}${f.onUpdate ? ` ON UPDATE ${f.onUpdate}` : ''}`
}
const indexText = (e: Entity, i: NonNullable<Entity['indexes']>[number]) => `${i.unique ? 'UNIQUE ' : ''}INDEX${i.name ? ' ' + i.name : ''}(${i.columns.map((id) => e.columns.find((c) => c.id === id)?.physicalName ?? id).join(', ')})`

function tableChanges(before: Project, after: Project): Change[] {
  const out: Change[] = []
  const a = byId(before.entities)
  const b = byId(after.entities)
  for (const e of after.entities) {
    const old = a.get(e.id)
    const name = e.physicalName || e.logicalName
    if (!old) {
      out.push({ kind: 'added', area: 'table', name, id: e.id, details: e.columns.map((c) => `+ ${colLabel(c)} ${colType(c)}${c.pk ? ' PK' : ''}${c.notNull ? ' NOT NULL' : ''}`) })
      continue
    }
    const details = fieldChanges(old, e, [
      { key: 'physicalName', label: tr('物理名') },
      { key: 'logicalName', label: tr('論理名') },
      { key: 'kind', label: tr('種類') },
      { key: 'schema', label: tr('スキーマ') },
      { key: 'comment', label: tr('コメント') },
    ])
    const oc = byId(old.columns)
    const nc = byId(e.columns)
    for (const c of e.columns) {
      const o = oc.get(c.id)
      if (!o) details.push(`+ ${tr('列')} ${colLabel(c)} ${colType(c)}${c.pk ? ' PK' : ''}${c.notNull ? ' NOT NULL' : ''}`)
      else {
        const ch = fieldChanges(o, c, COLUMN_FIELDS)
        if (ch.length) details.push(`~ ${tr('列')} ${colLabel(o)}: ${ch.join(' / ')}`)
      }
    }
    for (const c of old.columns) if (!nc.has(c.id)) details.push(`- ${tr('列')} ${colLabel(c)}`)
    const fk = (x: Entity) => new Map((x.foreignKeys ?? []).map((f) => [f.id, fkText(x, f)]))
    const of = fk(old)
    const nf = fk(e)
    for (const [id, t] of nf) if (!of.has(id)) details.push(`+ ${t}`)
    else if (of.get(id) !== t) details.push(`~ ${of.get(id)} -> ${t}`)
    for (const [id, t] of of) if (!nf.has(id)) details.push(`- ${t}`)
    const ix = (x: Entity) => new Map((x.indexes ?? []).map((i) => [i.id, indexText(x, i)]))
    const oi = ix(old)
    const ni = ix(e)
    for (const [id, t] of ni) if (!oi.has(id)) details.push(`+ ${t}`)
    else if (oi.get(id) !== t) details.push(`~ ${oi.get(id)} -> ${t}`)
    for (const [id, t] of oi) if (!ni.has(id)) details.push(`- ${t}`)
    if (details.length) out.push({ kind: 'changed', area: 'table', name, id: e.id, details })
  }
  for (const e of before.entities) if (!b.has(e.id)) out.push({ kind: 'removed', area: 'table', name: e.physicalName || e.logicalName, id: e.id, details: [] })
  return out
}

// ---------- actors, use cases ----------

function useCaseChanges(before: Project, after: Project): Change[] {
  const out: Change[] = []
  const actorName = (p: Project, id: string | null) => (id ? (p.actors.find((x) => x.id === id)?.name ?? id) : '')
  const ucName = (p: Project, id: string) => p.useCases.find((x) => x.id === id)?.name ?? id
  const a = byId(before.actors)
  for (const x of after.actors) {
    const o = a.get(x.id)
    if (!o) out.push({ kind: 'added', area: 'actor', name: x.name, id: x.id, details: [] })
    else {
      const d = fieldChanges(o, x, [
        { key: 'name', label: tr('名前') },
        { key: 'kind', label: tr('種類') },
        { key: 'detail', label: tr('詳細') },
      ])
      if (d.length) out.push({ kind: 'changed', area: 'actor', name: x.name, id: x.id, details: d })
    }
  }
  const nb = byId(after.actors)
  for (const x of before.actors) if (!nb.has(x.id)) out.push({ kind: 'removed', area: 'actor', name: x.name, id: x.id, details: [] })

  const u = byId(before.useCases)
  const FLOWS: { key: 'basicFlow' | 'alternativeFlows' | 'exceptionFlows' | 'preconditions' | 'postconditions' | 'summary' | 'remarks'; label: string }[] = [
    { key: 'summary', label: tr('概要') },
    { key: 'preconditions', label: tr('事前条件') },
    { key: 'postconditions', label: tr('事後条件') },
    { key: 'basicFlow', label: tr('基本フロー') },
    { key: 'alternativeFlows', label: tr('代替フロー') },
    { key: 'exceptionFlows', label: tr('例外フロー') },
    { key: 'remarks', label: tr('備考') },
  ]
  for (const c of after.useCases) {
    const o = u.get(c.id)
    const label = `${c.code ? c.code + ' ' : ''}${c.name}`
    if (!o) {
      out.push({ kind: 'added', area: 'usecase', name: label, id: c.id, details: [] })
      continue
    }
    const details = fieldChanges(o, c, [
      { key: 'code', label: tr('番号') },
      { key: 'name', label: tr('名前') },
    ])
    if (o.primaryActorId !== c.primaryActorId) details.push(`${tr('主アクター')}: ${actorName(before, o.primaryActorId) || '(' + tr('なし') + ')'} -> ${actorName(after, c.primaryActorId) || '(' + tr('なし') + ')'}`)
    if (!same([...o.secondaryActorIds].sort(), [...c.secondaryActorIds].sort())) details.push(`${tr('副アクター')}: ${o.secondaryActorIds.map((i) => actorName(before, i)).join(', ') || '-'} -> ${c.secondaryActorIds.map((i) => actorName(after, i)).join(', ') || '-'}`)
    if (!same([...o.relatedIds].sort(), [...c.relatedIds].sort())) details.push(`${tr('関連')}: ${o.relatedIds.map((i) => ucName(before, i)).join(', ') || '-'} -> ${c.relatedIds.map((i) => ucName(after, i)).join(', ') || '-'}`)
    for (const f of FLOWS) {
      if (o[f.key] === c[f.key]) continue
      details.push(`${f.label}:`, ...linesChange(o[f.key], c[f.key]).map((l) => `  ${l}`))
    }
    if (details.length) out.push({ kind: 'changed', area: 'usecase', name: label, id: c.id, details })
  }
  const nu = byId(after.useCases)
  for (const c of before.useCases) if (!nu.has(c.id)) out.push({ kind: 'removed', area: 'usecase', name: `${c.code ? c.code + ' ' : ''}${c.name}`, id: c.id, details: [] })
  return out
}

// ---------- classes, diagrams ----------

const classesOf = (p: Project) => p.diagrams.flatMap((d) => (d.type === 'class' ? d.classes : []))

function classChanges(before: Project, after: Project): Change[] {
  const out: Change[] = []
  const a = new Map(classesOf(before).map((c) => [c.id, c]))
  const seen = new Set<string>()
  for (const c of classesOf(after)) {
    if (seen.has(c.id)) continue
    seen.add(c.id)
    const o = a.get(c.id)
    if (!o) {
      out.push({ kind: 'added', area: 'class', name: c.name, id: c.id, details: [...capped(nonEmpty(c.attributes), '+'), ...capped(nonEmpty(c.operations), '+')] })
      continue
    }
    if (same(classContentOf(o), classContentOf(c))) continue
    const details = fieldChanges(o, c, [
      { key: 'name', label: tr('名前') },
      { key: 'kind', label: tr('種類') },
      { key: 'stereotype', label: tr('ステレオタイプ') },
      { key: 'typeParams', label: tr('型パラメータ') },
      { key: 'detail', label: tr('詳細') },
    ])
    if (o.attributes !== c.attributes) details.push(`${tr('属性')}:`, ...linesChange(o.attributes, c.attributes).map((l) => `  ${l}`))
    if (o.operations !== c.operations) details.push(`${tr('操作')}:`, ...linesChange(o.operations, c.operations).map((l) => `  ${l}`))
    if (details.length) out.push({ kind: 'changed', area: 'class', name: c.name, id: c.id, details })
  }
  const now = new Set(classesOf(after).map((c) => c.id))
  for (const [id, c] of a) if (!now.has(id)) out.push({ kind: 'removed', area: 'class', name: c.name, id, details: [] })
  return out
}

// The text of a diagram that the design says: its code. Tables and use cases are compared as shared objects instead, so ER diagrams have none.
function codeOf(p: Project, d: Diagram): string {
  if (d.type === 'er') return ''
  const exports = modelOf(d.type)?.exports ?? []
  const f = exports.find((x) => x.ext === '.puml') ?? exports.find((x) => x.ext === '.mmd') ?? exports.find((x) => x.ext === '.sysml')
  try {
    return f ? f.generate(p, d, 'both') : ''
  } catch {
    return ''
  }
}

function diagramChanges(before: Project, after: Project): Change[] {
  const out: Change[] = []
  const a = byId(before.diagrams)
  for (const d of after.diagrams) {
    const o = a.get(d.id)
    if (!o) {
      out.push({ kind: 'added', area: 'diagram', name: d.name, id: d.id, details: [`${tr('種類')}: ${modelOf(d.type)?.label ?? d.type}`] })
      continue
    }
    const details: string[] = []
    if (o.name !== d.name) details.push(`${tr('名前')}: ${o.name} -> ${d.name}`)
    const code = linesChange(codeOf(before, o), codeOf(after, d))
    details.push(...code)
    if (details.length) out.push({ kind: 'changed', area: 'diagram', name: d.name, id: d.id, details })
    // Detailed design in Markdown, per object.
    const ids = new Set([...Object.keys(o.docs ?? {}), ...Object.keys(d.docs ?? {})])
    for (const id of ids) {
      const x = o.docs?.[id] ?? ''
      const y = d.docs?.[id] ?? ''
      if (x === y) continue
      const name = docName(after, d, id) || docName(before, o, id) || tr('オブジェクト')
      out.push({ kind: !x ? 'added' : !y ? 'removed' : 'changed', area: 'doc', name, diagram: d.name, details: linesChange(x, y) })
    }
    // Memos.
    const memo = linesChange(o.notes.filter((n) => n.link === undefined).map((n) => n.text).join('\n'), d.notes.filter((n) => n.link === undefined).map((n) => n.text).join('\n'))
    if (memo.length) out.push({ kind: 'changed', area: 'note', name: d.name, diagram: d.name, details: memo })
  }
  const nb = byId(after.diagrams)
  for (const d of before.diagrams) if (!nb.has(d.id)) out.push({ kind: 'removed', area: 'diagram', name: d.name, id: d.id, details: [] })
  return out
}

export function diffProjects(before: Project, after: Project): ProjectDiff {
  const changes: Change[] = []
  if (before.name !== after.name) changes.push({ kind: 'changed', area: 'project', name: after.name, details: [`${tr('名前')}: ${before.name} -> ${after.name}`] })
  const rules = linesChange(before.rules ?? '', after.rules ?? '')
  if (rules.length) changes.push({ kind: 'changed', area: 'rules', name: tr('設計のルール'), details: rules })
  changes.push(...tableChanges(before, after), ...useCaseChanges(before, after), ...classChanges(before, after), ...diagramChanges(before, after))
  return { changes }
}

// ---------- reading it ----------

export type Purpose = 'implementation' | 'test' | 'review'

const AREAS: { area: Area; title: () => string }[] = [
  { area: 'project', title: () => tr('プロジェクト') },
  { area: 'rules', title: () => tr('設計のルール') },
  { area: 'table', title: () => tr('テーブル') },
  { area: 'usecase', title: () => tr('ユースケース') },
  { area: 'actor', title: () => tr('アクター') },
  { area: 'class', title: () => tr('クラス') },
  { area: 'diagram', title: () => tr('図') },
  { area: 'doc', title: () => tr('詳細設計(Markdown)') },
  { area: 'note', title: () => tr('メモ') },
]
const SIGN: Record<Kind, string> = { added: '+', changed: '~', removed: '-' }

// Around what changed: the tables joined to a changed table by a foreign key, the use cases related to a changed one. A change there can break them too.
export function neighbours(before: Project, after: Project, diff: ProjectDiff): { tables: string[]; useCases: string[] } {
  const changedTables = new Set(diff.changes.filter((c) => c.area === 'table' && c.id).map((c) => c.id!))
  const tables = new Set<string>()
  const nameOf = (p: Project, id: string) => p.entities.find((e) => e.id === id)?.physicalName
  for (const p of [before, after])
    for (const e of p.entities)
      for (const f of e.foreignKeys ?? []) {
        const parent = f.ref.entityId ?? p.entities.find((x) => x.physicalName === f.ref.table)?.id
        if (parent && changedTables.has(parent) && !changedTables.has(e.id)) tables.add(e.physicalName)
        if (changedTables.has(e.id) && parent && !changedTables.has(parent)) {
          const n = nameOf(p, parent)
          if (n) tables.add(n)
        }
      }
  const changedUcs = new Set(diff.changes.filter((c) => c.area === 'usecase' && c.id).map((c) => c.id!))
  const ucs = new Set<string>()
  for (const p of [before, after])
    for (const u of p.useCases) {
      for (const r of u.relatedIds) {
        if (changedUcs.has(u.id) && !changedUcs.has(r)) ucs.add(p.useCases.find((x) => x.id === r)?.name ?? '')
        if (changedUcs.has(r) && !changedUcs.has(u.id)) ucs.add(u.name)
      }
    }
  ucs.delete('')
  return { tables: [...tables].sort(), useCases: [...ucs].sort() }
}

export function diffToMarkdown(before: Project, after: Project, opts: { purpose?: Purpose; from?: string; to?: string } = {}): string {
  const diff = diffProjects(before, after)
  const out: string[] = [`# ${tr('設計の変更')}: ${opts.from ?? ''} -> ${opts.to ?? ''}`, '']
  if (!diff.changes.length) return out.concat(tr('変更はありません。')).join('\n') + '\n'
  out.push(tr('+ 追加 / ~ 変更 / - 削除。名前が変わった物は、変更として示します。'), '')
  for (const { area, title } of AREAS) {
    const list = diff.changes.filter((c) => c.area === area)
    if (!list.length) continue
    out.push(`## ${title()}`, '')
    for (const c of list) {
      out.push(`- ${SIGN[c.kind]} **${c.name}**${c.diagram ? ` (${c.diagram})` : ''}`)
      for (const d of c.details) out.push(`    ${d}`)
    }
    out.push('')
  }
  const near = neighbours(before, after, diff)
  const tables = diff.changes.filter((c) => c.area === 'table')
  const ucs = diff.changes.filter((c) => c.area === 'usecase')
  const flows = diff.changes.filter((c) => c.area === 'diagram' && c.kind !== 'removed')
  const hints: string[] = []
  const p = opts.purpose
  if (p !== 'test') {
    if (tables.length) hints.push(tr('実装: テーブルが変わっています。DBの変更(マイグレーション)と、そのテーブルを使うコード(モデル・クエリ)を直します。DB差分SQLは、プラグイン「DB差分反映SQL」で作れます。'))
    if (ucs.length) hints.push(tr('実装: 変わったユースケースの処理(画面・API)を、変更後のフローに合わせます。'))
    if (flows.length) hints.push(tr('実装: 変わった図({names})の処理の流れを確かめます。', { names: flows.map((f) => f.name).join(', ') }))
  }
  if (p !== 'implementation') {
    if (ucs.length) hints.push(tr('テスト: 変わったユースケースの基本・代替・例外フローを、テストし直します。'))
    if (tables.length) hints.push(tr('テスト: 変わった列の制約(NOT NULL・UNIQUE・外部キー・既定値)と、データの移行をテストします。'))
    if (near.tables.length) hints.push(tr('回帰の確認範囲(外部キーで結ばれた周辺のテーブル): {names}', { names: near.tables.join(', ') }))
    if (near.useCases.length) hints.push(tr('回帰の確認範囲(関連するユースケース): {names}', { names: near.useCases.join(', ') }))
  }
  hints.push(tr('この一覧にない物は、変わっていません。むやみに直さないでください。どのファイルを直すかは、あなたのリポジトリで決めてください。'))
  out.push(`## ${tr('影響範囲のヒント')}`, '', ...hints.map((h) => `- ${h}`), '')
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n'
}
