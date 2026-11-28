import { useMemo, useState } from 'react'
import { Modal } from './Dialogs'
import type { Commit } from './diagrams/types'
import { applyDiff, compareTable, defaultChoice, diffTables, summarize, type Choice, type Status, type TableDiff } from './importer/diff'
import type { ImportResult } from './plugins/types'
import type { Project } from './types'
import { tr } from './i18n'

const STATUS_LABEL: Record<Status, string> = { new: tr('新規'), changed: tr('変更'), removed: tr('削除候補'), same: tr('変更なし') }
const FILTERS: (Status | 'all')[] = ['all', 'new', 'changed', 'removed', 'same']
const PAGE = 200
const SYSTEM = new Set(['pg_catalog', 'information_schema', 'pg_toast'])

export function ImportDialog({ project, commit, data, source, onClose }: { project: Project; commit: Commit; data: ImportResult; source: string; onClose: () => void }) {
  const [phase, setPhase] = useState<'review' | 'done'>('review')
  const [cmp, setCmp] = useState<string | null>(null)
  const dump = data
  const [schemas, setSchemas] = useState<Set<string>>(() => new Set(data.schemas.filter((s) => !SYSTEM.has(s) && data.tables.some((t) => t.schema === s))))
  const [partitions, setPartitions] = useState(false)
  const [commentAsLogical, setCommentAsLogical] = useState(true)
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [filter, setFilter] = useState<Status | 'all'>('all')
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [shown, setShown] = useState(PAGE)
  const [result, setResult] = useState('')
  const fileName = data.title ?? ''

  const diffs = useMemo(() => {
    if (!dump) return []
    const tables = dump.tables.filter((t) => schemas.has(t.schema) && (partitions || !t.partitionOf))
    return diffTables(project, { tables, schemas: dump.schemas.filter((s) => schemas.has(s)) })
  }, [dump, schemas, partitions, project])

  const cmpDiff = cmp ? diffs.find((d) => d.key === cmp) : undefined
  const choiceOf = (d: TableDiff) => choices[d.key] ?? defaultChoice(d.status)
  const count = (s: Status) => diffs.filter((d) => d.status === s).length
  const visible = diffs.filter((d) => (filter === 'all' ? d.status !== 'same' : d.status === filter))
  const sum = summarize(diffs, choices)
  const total = sum.added + sum.updated + sum.removed + sum.copied

  const setAll = (c: (d: TableDiff) => Choice) => setChoices(Object.fromEntries(diffs.map((d) => [d.key, c(d)])))
  const toggle = (s: Set<string>, v: string) => {
    const n = new Set(s)
    if (n.has(v)) n.delete(v)
    else n.add(v)
    return n
  }

  const apply = () => {
    commit((p) => applyDiff(p, diffs, choices, { commentAsLogical }))
    const parts = [sum.added && tr('新規{added}', { added: sum.added }), sum.updated && tr('更新{updated}', { updated: sum.updated }), sum.copied && tr('コピー{copied}', { copied: sum.copied }), sum.removed && tr('削除{removed}', { removed: sum.removed })].filter(Boolean)
    setResult(tr('{n} を反映しました。ER図では「テーブルを追加」から検索して配置できます。', { n: parts.join(' / ') }))
    setPhase('done')
  }

  return (
    <Modal title={tr('DBから取り込み({source})', { source })} onClose={onClose} wide={!!cmpDiff}>
      {phase === 'review' && cmpDiff && <Compare diff={cmpDiff} onBack={() => setCmp(null)} />}
      {phase === 'review' && dump && !cmpDiff && (
        <>
          <div className="dim">
            {fileName}: {tr('新規 {a} / 変更 {b} / 削除候補 {c} / 変更なし {d}', { a: count('new'), b: count('changed'), c: count('removed'), d: count('same') })}
          </div>
          <div className="imp-opts">
            <div className="chips" role="group" aria-label={tr('スキーマ')}>
              {dump.schemas
                .filter((s) => !SYSTEM.has(s) && dump.tables.some((t) => t.schema === s))
                .map((s) => (
                  <button key={s} className={`btn${schemas.has(s) ? ' on' : ''}`} aria-pressed={schemas.has(s)} onClick={() => setSchemas((x) => toggle(x, s))}>
                    {s}
                  </button>
                ))}
            </div>
            <label className="chk">
              <input type="checkbox" checked={commentAsLogical} onChange={(e) => setCommentAsLogical(e.target.checked)} />
              {tr('DBのコメントを論理名にも使う(空の論理名のみ)')}
            </label>
            {dump.tables.some((t) => t.partitionOf) && (
              <label className="chk">
                <input type="checkbox" checked={partitions} onChange={(e) => setPartitions(e.target.checked)} />
                {tr('パーティションの子テーブルも含める')}
              </label>
            )}
          </div>
          <div className="seg imp-bar" role="group" aria-label={tr('表示')}>
            {FILTERS.map((f) => (
              <button key={f} className={`btn${filter === f ? ' on' : ''}`} onClick={() => (setFilter(f), setShown(PAGE))}>
                {f === 'all' ? tr('差分あり') : STATUS_LABEL[f]}
              </button>
            ))}
          </div>
          <div className="row imp-bar">
            <button className="btn" onClick={() => setAll((d) => defaultChoice(d.status))}>
              {tr('新規・変更を反映')}
            </button>
            <button className="btn" onClick={() => setAll(() => 'skip')}>
              {tr('すべてスキップ')}
            </button>
          </div>
          <div className="plist imp-list">
            {visible.slice(0, shown).map((d) => {
              const name = d.incoming ? `${d.incoming.schema}.${d.incoming.name}` : d.key
              const c = choiceOf(d)
              return (
                <div key={d.key} className={`imp-row ${d.status}${c === 'skip' ? ' skipped' : ''}`}>
                  <div className="imp-head">
                    <button className="btn icon" aria-expanded={open.has(d.key)} aria-label={tr('詳細')} onClick={() => setOpen((s) => toggle(s, d.key))}>
                      {open.has(d.key) ? '▾' : '▸'}
                    </button>
                    <span className="imp-name">
                      {d.incoming?.kind === 'view' || d.entity?.kind === 'view' ? <small className="imp-kind">VIEW</small> : null}
                      {d.incoming?.kind === 'sequence' || d.entity?.kind === 'sequence' ? <small className="imp-kind">SEQ</small> : null}
                      {name}
                      {d.entity && d.entity.logicalName ? <small> ({d.entity.logicalName})</small> : null}
                    </span>
                    {d.status === 'changed' && (
                      <button className="btn imp-cmp" onClick={() => setCmp(d.key)}>
                        {tr('差分確認')}
                      </button>
                    )}
                    <span className={`imp-badge ${d.status}`}>{STATUS_LABEL[d.status]}</span>
                    <select aria-label={tr('扱い')} value={c} onChange={(e) => setChoices((s) => ({ ...s, [d.key]: e.target.value as Choice }))}>
                      <option value="apply">{d.status === 'removed' ? tr('削除する') : tr('反映')}</option>
                      <option value="skip">{tr('スキップ')}</option>
                      {d.status !== 'removed' && <option value="copy">{tr('コピーとして追加')}</option>}
                    </select>
                  </div>
                  {open.has(d.key) && (
                    <div className="imp-detail">
                      {d.status === 'new' && <div>{tr('{n} カラム', { n: d.incoming!.columns.length })}{d.incoming!.kind === 'view' ? tr('(ビューは列情報を取得できません)') : ''}</div>}
                      {d.kindChanged && <div>{tr('種類が変わります')}: {d.entity!.kind.toUpperCase()} → {d.incoming!.kind.toUpperCase()}</div>}
                      {d.changes.map((ch) => (
                        <div key={`${ch.kind}:${ch.name}`} className={`imp-ch ${ch.kind}`}>
                          <b>{ch.kind === 'add' ? tr('＋') : ch.kind === 'remove' ? tr('－') : tr('～')} {ch.name}</b> {ch.details.join(' / ')}
                        </div>
                      ))}
                      {d.status === 'removed' && <div>{tr('ダンプにありません')}{d.usedIn ? tr('({usedIn}個のER図で使用中。削除すると図からも外れます)', { usedIn: d.usedIn }) : ''}</div>}
                      {d.status === 'changed' && d.usedIn > 0 && <div className="dim">{tr('{n}個のER図で使用中', { n: d.usedIn })}</div>}
                    </div>
                  )}
                </div>
              )
            })}
            {visible.length === 0 && <div className="dim">{tr('該当するテーブルはありません')}</div>}
            {visible.length > shown && (
              <button className="btn" onClick={() => setShown((n) => n + PAGE)}>
                {tr('さらに表示')} ({visible.length - shown})
              </button>
            )}
          </div>
          <div className="row">
            <button className="btn" onClick={onClose}>
              {tr('やめる')}
            </button>
            <span className="sp" />
            <span className="dim">
              {tr('新規{a} 更新{b} コピー{c} 削除{d}', { a: sum.added, b: sum.updated, c: sum.copied, d: sum.removed })}
            </span>
            <button className="btn primary" disabled={total === 0} onClick={apply}>
              {tr('{n}件を反映', { n: total })}
            </button>
          </div>
        </>
      )}
      {phase === 'done' && (
        <div className="imp-pick">
          <p>{result}</p>
          <button className="btn primary" onClick={onClose}>
            {tr('閉じる')}
          </button>
        </div>
      )}
    </Modal>
  )
}

// Before (current project) on the left, after (the dump) on the right; differing attributes are marked.
function Compare({ diff, onBack }: { diff: TableDiff; onBack: () => void }) {
  const sections = compareTable(diff)
  const name = diff.incoming ? `${diff.incoming.schema}.${diff.incoming.name}` : diff.key
  const cell = (tokens: string[] | undefined, other: string[] | undefined) =>
    tokens ? tokens.map((t, i) => <span key={i} className={other && !other.includes(t) ? 'tk' : undefined}>{t} </span>) : null
  return (
    <>
      <div className="row">
        <button className="btn" onClick={onBack}>
          {tr('← 一覧へ戻る')}
        </button>
        <b className="imp-cmp-title">{name}</b>
      </div>
      <div className="cmp">
        <div className="cmp-head">
          <span />
          <span>{tr('現在(取り込み前)')}</span>
          <span>{tr('ダンプ(取り込み後)')}</span>
        </div>
        {sections.map((s) => (
          <div key={s.title}>
            <div className="cmp-sec">{s.title}</div>
            {s.rows.map((r, i) => (
              <div key={i} className={`cmp-row ${r.state}`}>
                <span className="cmp-name">{r.name}</span>
                <span className="cmp-cell l">{cell(r.left, r.right)}</span>
                <span className="cmp-cell r">{cell(r.right, r.left)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  )
}
