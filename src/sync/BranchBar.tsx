import { useEffect, useState } from 'react'
import { Modal } from '../Dialogs'
import { tr } from '../i18n'
import { diffToMarkdown } from '../diff/projectDiff'
import type { Choice, Conflict as MergeConflictItem } from '../diff/projectMerge'
import { listProjects } from '../db'
import type { Project } from '../types'
import { family as localFamily } from './family'
import { parentMap } from './localBranches'
import type { Commit } from './git'
import { ApiError, type MergeConflict, type MergeView, type RemoteProject } from './api'
import type { Sync } from './useSync'

// The branches of the open project (on the server): the one it was cut from, the ones cut from it, a new one to cut, and merging. A branch is a project
// of its own, so a branch is opened like a project. Merging takes what changed on one side since they were cut (or last merged) into the other;
// what both changed differently is settled one by one. The state before a merge is kept as an automatic snapshot, so a merge can be undone.
type Plan = { source: string; sourceName: string; into: string; intoName: string }

const lineClass = (l: string) =>
  /^\s*- \+ /.test(l) || /^\s{4}\+ /.test(l) ? 'diff-add' : /^\s*- - /.test(l) || /^\s{4}- /.test(l) ? 'diff-del' : /^\s*- ~ /.test(l) || /^\s{4}~ /.test(l) ? 'diff-chg' : ''

type Node = { p: RemoteProject; depth: number }

// The family of the open project: its root and everything cut from it, as a tree (a parent the person cannot see ends the climb).
function family(all: RemoteProject[], currentId: string): Node[] {
  const byId = new Map(all.map((p) => [p.id, p]))
  let root = byId.get(currentId)
  while (root?.parentId && byId.has(root.parentId)) root = byId.get(root.parentId)
  if (!root) return []
  const out: Node[] = []
  const walk = (p: RemoteProject, depth: number) => {
    out.push({ p, depth })
    for (const c of all.filter((x) => x.parentId === p.id).sort((a, b) => a.name.localeCompare(b.name))) walk(c, depth + 1)
  }
  walk(root, 0)
  return out
}

// All the branches of the open project: list, search, cut a new one, delete, merge, switch. A branch is a project of its own, so switching opens it.
function Branches({ sync, current, onOpen, onClose }: { sync: Sync; current: Project; onOpen: (p: Project) => void; onClose: () => void }) {
  const [all, setAll] = useState<RemoteProject[] | null>(null)
  const [q, setQ] = useState('')
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [plan, setPlan] = useState<Plan | null>(null)
  const [del, setDel] = useState<string | null>(null)
  const load = () =>
    sync.remoteList().then(
      (l) => {
        sync.markBranches(l)
        setAll(l)
      },
      (e) => setErr(e instanceof ApiError ? e.message : String(e)),
    )
  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current.id])
  const guard = async (f: () => Promise<void>) => {
    setBusy(true)
    setErr('')
    try {
      await f()
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : String(e))
    }
    setBusy(false)
  }
  // The server's copy is what is cut and merged, so what is not pushed yet is not in it.
  const synced = sync.status === 'idle' && !sync.dirty && sync.ahead === 0
  const nodes = all ? family(all, current.id) : []
  const word = q.trim().toLowerCase()
  const shown = nodes.filter((n) => !word || n.p.name.toLowerCase().includes(word) || n.p.id === current.id)
  const cur = nodes.find((n) => n.p.id === current.id)?.p
  // Merging is between a branch and the one it was cut from.
  const mergesWith = (p: RemoteProject): Plan[] => {
    if (!cur || p.id === cur.id) return []
    if (p.parentId === cur.id)
      return [
        { source: p.id, sourceName: p.name, into: cur.id, intoName: current.name },
        { source: cur.id, sourceName: current.name, into: p.id, intoName: p.name },
      ]
    if (cur.parentId === p.id)
      return [
        { source: cur.id, sourceName: current.name, into: p.id, intoName: p.name },
        { source: p.id, sourceName: p.name, into: cur.id, intoName: current.name },
      ]
    return []
  }
  const open = (id: string) =>
    guard(async () => {
      onOpen(await sync.fetchRemote(id))
      onClose()
    })
  return (
    <>
      <div className="members">
        <small className="dim">
          {tr('ブランチは、プロジェクトから切り出した別のプロジェクトです。決まっていない改修はブランチで進め、できたらマージで元へ取り込みます。AIアプリ(MCP)も、ブランチを指定して作業できます。')}
        </small>
        {err && <div className="err">{err}</div>}
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            guard(async () => {
              const p = await sync.createBranch(name.trim() || tr('{name} のブランチ', { name: current.name }))
              setName('')
              onOpen(p)
              onClose()
            })
          }}
        >
          <input type="text" value={name} placeholder={tr('新しいブランチの名前(例: 決済の改修)')} onChange={(e) => setName(e.target.value)} style={{ flex: 1 }} disabled={!synced} />
          <button className="btn primary" type="submit" disabled={busy || !synced}>
            {tr('「{name}」から切り出す', { name: current.name })}
          </button>
        </form>
        {!synced && <small className="dim">{tr('コミットして Push してから、切り出し・マージができます(サーバー上の版が対象です)。')}</small>}
        <input type="search" aria-label={tr('ブランチを検索')} placeholder={tr('ブランチを検索')} autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="plist scroll">
          {all === null && !err && <small className="dim">{tr('読み込み中…')}</small>}
          {all && shown.length === 0 && <small className="dim">{tr('該当するブランチはありません')}</small>}
          {shown.map(({ p, depth }) => {
            const merges = mergesWith(p)
            const isCur = p.id === current.id
            return (
              <div key={p.id} className={`prow${isCur ? ' cur' : ''}`} style={{ marginLeft: depth * 16 }}>
                <div className="info">
                  <b>{p.name}</b>
                  <small>
                    {[
                      isCur ? tr('いま開いている') : '',
                      depth === 0 ? tr('元のプロジェクト') : '',
                      p.id === cur?.parentId ? tr('切り出し元(親)') : '',
                      p.parentId === current.id ? tr('ここから切り出した') : '',
                    ]
                      .filter(Boolean)
                      .join(' / ') || ' '}
                  </small>
                </div>
                {del === p.id ? (
                  <>
                    <button className="btn" onClick={() => setDel(null)}>
                      {tr('やめる')}
                    </button>
                    <button
                      className="btn danger"
                      disabled={busy}
                      onClick={() =>
                        guard(async () => {
                          await sync.deleteRemote(p.id)
                          setDel(null)
                          await load()
                        })
                      }
                    >
                      {tr('削除する')}
                    </button>
                  </>
                ) : (
                  <>
                    {!isCur && (
                      <button className="btn" disabled={busy} onClick={() => open(p.id)}>
                        {tr('切り替え')}
                      </button>
                    )}
                    {merges.map((m) => (
                      <button
                        key={m.source + m.into}
                        className="btn"
                        disabled={busy || !synced}
                        title={tr('「{from}」を「{to}」へマージ', { from: m.sourceName, to: m.intoName })}
                        onClick={() => setPlan(m)}
                      >
                        {m.into === current.id ? tr('取り込む…') : tr('マージ先へ…')}
                      </button>
                    ))}
                    {p.role === 'owner' && (
                      <button className="btn danger" disabled={busy} onClick={() => setDel(p.id)}>
                        {tr('削除')}
                      </button>
                    )}
                  </>
                )}
              </div>
            )
          })}
        </div>
        {del && <small className="dim">{tr('サーバーから削除します。このブラウザのコピーは残ります。このブランチから切り出したブランチは、元のつながりが外れます。')}</small>}
      </div>
      {plan && (
        <MergeDialog
          sync={sync}
          plan={plan}
          onDone={async (intoCurrent) => {
            setPlan(null)
            if (intoCurrent) await sync.useServer()
            await load()
          }}
          onClose={() => setPlan(null)}
        />
      )}
    </>
  )
}

// The branches of a project that is only in this browser: the same as on the server, kept here (see ./localBranches.ts).
function LocalBranches({ sync, current, onOpen, onClose }: { sync: Sync; current: Project; onOpen: (p: Project) => void; onClose: () => void }) {
  const [all, setAll] = useState<Project[] | null>(null)
  const [q, setQ] = useState('')
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [plan, setPlan] = useState<Plan | null>(null)
  const [del, setDel] = useState<string | null>(null)
  const load = () =>
    listProjects().then(
      (l) => setAll(l.map((p) => (p.id === current.id ? current : p))),
      (e) => setErr(String(e)),
    )
  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current.id])
  const guard = async (f: () => Promise<void>) => {
    setBusy(true)
    setErr('')
    try {
      await f()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
    setBusy(false)
  }
  const parents = parentMap()
  const nodes = all ? localFamily(all, parents, current.id) : []
  const word = q.trim().toLowerCase()
  const shown = nodes.filter((n) => !word || n.p.name.toLowerCase().includes(word) || n.p.id === current.id)
  // Merging is between a branch and the one it was cut from.
  const mergesWith = (p: Project): Plan[] => {
    if (p.id === current.id) return []
    if (parents[p.id] === current.id)
      return [
        { source: p.id, sourceName: p.name, into: current.id, intoName: current.name },
        { source: current.id, sourceName: current.name, into: p.id, intoName: p.name },
      ]
    if (parents[current.id] === p.id)
      return [
        { source: current.id, sourceName: current.name, into: p.id, intoName: p.name },
        { source: p.id, sourceName: p.name, into: current.id, intoName: current.name },
      ]
    return []
  }
  const clean = !sync.dirty
  return (
    <>
      <div className="members">
        <small className="dim">
          {tr('ブランチは、プロジェクトから切り出した別のプロジェクトです。決まっていない改修はブランチで進め、できたらマージで元へ取り込みます。このブラウザの中だけにあります。')}
        </small>
        {err && <div className="err">{err}</div>}
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            guard(async () => {
              const p = await sync.cutLocal(name.trim() || tr('{name} のブランチ', { name: current.name }))
              setName('')
              onOpen(p)
              onClose()
            })
          }}
        >
          <input type="text" value={name} placeholder={tr('新しいブランチの名前(例: 決済の改修)')} onChange={(e) => setName(e.target.value)} style={{ flex: 1 }} disabled={!clean} />
          <button className="btn primary" type="submit" disabled={busy || !clean}>
            {tr('「{name}」から切り出す', { name: current.name })}
          </button>
        </form>
        {!clean && <small className="dim">{tr('コミットしてから、切り出し・マージができます。')}</small>}
        <input type="search" aria-label={tr('ブランチを検索')} placeholder={tr('ブランチを検索')} autoComplete="off" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="plist scroll">
          {all === null && !err && <small className="dim">{tr('読み込み中…')}</small>}
          {all && shown.length === 0 && <small className="dim">{tr('該当するブランチはありません')}</small>}
          {shown.map(({ p, depth }) => {
            const merges = mergesWith(p)
            const isCur = p.id === current.id
            return (
              <div key={p.id} className={`prow${isCur ? ' cur' : ''}`} style={{ marginLeft: depth * 16 }}>
                <div className="info">
                  <b>{p.name}</b>
                  <small>
                    {[
                      isCur ? tr('いま開いている') : '',
                      depth === 0 ? tr('元のプロジェクト') : '',
                      p.id === parents[current.id] ? tr('切り出し元(親)') : '',
                      parents[p.id] === current.id ? tr('ここから切り出した') : '',
                    ]
                      .filter(Boolean)
                      .join(' / ') || ' '}
                  </small>
                </div>
                {del === p.id ? (
                  <>
                    <button className="btn" onClick={() => setDel(null)}>
                      {tr('やめる')}
                    </button>
                    <button
                      className="btn danger"
                      disabled={busy}
                      onClick={() =>
                        guard(async () => {
                          const parent = parents[p.id]
                          await sync.removeLocal(p.id)
                          setDel(null)
                          // The open one is gone: its parent is opened.
                          if (isCur && parent) {
                            const next = (all ?? []).find((x) => x.id === parent)
                            if (next) {
                              onOpen(next)
                              onClose()
                              return
                            }
                          }
                          await load()
                        })
                      }
                    >
                      {tr('削除する')}
                    </button>
                  </>
                ) : (
                  <>
                    {!isCur && (
                      <button
                        className="btn"
                        disabled={busy || !clean}
                        title={clean ? undefined : tr('コミットしていない変更があります')}
                        onClick={() => {
                          onOpen(p)
                          onClose()
                        }}
                      >
                        {tr('切り替え')}
                      </button>
                    )}
                    {merges.map((m) => (
                      <button
                        key={m.source + m.into}
                        className="btn"
                        disabled={busy || !clean}
                        title={tr('「{from}」を「{to}」へマージ', { from: m.sourceName, to: m.intoName })}
                        onClick={() => setPlan(m)}
                      >
                        {m.into === current.id ? tr('取り込む…') : tr('マージ先へ…')}
                      </button>
                    ))}
                    {depth > 0 && (
                      <button className="btn danger" disabled={busy} onClick={() => setDel(p.id)}>
                        {tr('削除')}
                      </button>
                    )}
                  </>
                )}
              </div>
            )
          })}
        </div>
        {del && <small className="dim">{tr('このブラウザから削除します。元に戻せません。')}</small>}
      </div>
      {plan && (
        <LocalMergeDialog
          sync={sync}
          plan={plan}
          onDone={async () => {
            setPlan(null)
            await load()
          }}
          onClose={() => setPlan(null)}
        />
      )}
    </>
  )
}

function LocalMergeDialog({ sync, plan, onDone, onClose }: { sync: Sync; plan: Plan; onDone: () => Promise<void>; onClose: () => void }) {
  const [view, setView] = useState<{ markdown: string; conflicts: MergeConflictItem[] } | null>(null)
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  useEffect(() => {
    sync.planLocal(plan.source, plan.into).then(
      (r) => setView(r.view),
      (e) => setErr(e instanceof Error ? e.message : String(e)),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const settled = view ? view.conflicts.every((c) => choices[c.path]) : false
  const run = async () => {
    setBusy(true)
    setErr('')
    try {
      await sync.mergeLocal(plan.source, plan.into, choices)
      setDone(true)
      await onDone()
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e))
    }
    setBusy(false)
  }
  return (
    <Modal title={tr('「{from}」を「{to}」へマージ', { from: plan.sourceName, to: plan.intoName })} wide onClose={onClose}>
      <div className="members">
        {err && <div className="err">{err}</div>}
        {!view && !err && <small className="dim">{tr('読み込み中…')}</small>}
        {view && (
          <>
            <small className="dim">{tr('「{to}」に取り込まれる内容です。「{from}」だけが変えた物は、そのまま入ります。', { from: plan.sourceName, to: plan.intoName })}</small>
            <pre className="diff-md">
              {view.markdown.split('\n').map((l, i) => (
                <div key={i} className={lineClass(l)}>
                  {l || ' '}
                </div>
              ))}
            </pre>
            {view.conflicts.length > 0 && (
              <>
                <div className="err">{tr('両方が変えていた物が{n}件あります。1件ずつ選んでください。', { n: view.conflicts.length })}</div>
                {view.conflicts.map((c) => (
                  <Conflict key={c.path} c={c} from={plan.sourceName} to={plan.intoName} value={choices[c.path]} onPick={(v) => setChoices((x) => ({ ...x, [c.path]: v }))} />
                ))}
              </>
            )}
            <small className="dim">{tr('マージの前の状態は、「{to}」の履歴(コミット)に残っています。', { to: plan.intoName })}</small>
            <div className="row">
              <button className="btn" onClick={onClose}>
                {tr('やめる')}
              </button>
              <button className="btn primary" disabled={busy || done || !settled} onClick={run}>
                {tr('マージする')}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

function MergeDialog({ sync, plan, onDone, onClose }: { sync: Sync; plan: Plan; onDone: (intoCurrent: boolean) => Promise<void>; onClose: () => void }) {
  const [view, setView] = useState<MergeView | null>(null)
  const [choices, setChoices] = useState<Record<string, 'ours' | 'theirs'>>({})
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  useEffect(() => {
    sync.mergeBranch(plan.source, plan.into, { apply: false }).then(setView, (e) => setErr(e instanceof ApiError ? e.message : String(e)))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const settled = view ? view.conflicts.every((c) => choices[c.path]) : false
  const run = async () => {
    setBusy(true)
    setErr('')
    try {
      await sync.mergeBranch(plan.source, plan.into, { apply: true, choices })
      setDone(true)
      await onDone(plan.into === sync.openId())
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : String(e))
    }
    setBusy(false)
  }
  return (
    <Modal title={tr('「{from}」を「{to}」へマージ', { from: plan.sourceName, to: plan.intoName })} wide onClose={onClose}>
      <div className="members">
        {err && <div className="err">{err}</div>}
        {!view && !err && <small className="dim">{tr('読み込み中…')}</small>}
        {view && (
          <>
            <small className="dim">{tr('「{to}」に取り込まれる内容です。「{from}」だけが変えた物は、そのまま入ります。', { from: plan.sourceName, to: plan.intoName })}</small>
            <pre className="diff-md">
              {view.markdown.split('\n').map((l, i) => (
                <div key={i} className={lineClass(l)}>
                  {l || ' '}
                </div>
              ))}
            </pre>
            {view.conflicts.length > 0 && (
              <>
                <div className="err">{tr('両方が変えていた物が{n}件あります。1件ずつ選んでください。', { n: view.conflicts.length })}</div>
                {view.conflicts.map((c) => (
                  <Conflict key={c.path} c={c} from={plan.sourceName} to={plan.intoName} value={choices[c.path]} onPick={(v) => setChoices((x) => ({ ...x, [c.path]: v }))} />
                ))}
              </>
            )}
            <small className="dim">{tr('マージの前の状態は、自動の保存点として残ります。サーバー画面の保存点から、元に戻せます。')}</small>
            <div className="row">
              <button className="btn" onClick={onClose}>
                {tr('やめる')}
              </button>
              <button className="btn primary" disabled={busy || done || !settled} onClick={run}>
                {tr('マージする')}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

function Conflict({ c, from, to, value, onPick }: { c: MergeConflict; from: string; to: string; value?: 'ours' | 'theirs'; onPick: (v: 'ours' | 'theirs') => void }) {
  return (
    <div className="prow" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
      <b>{c.title}</b>
      <small className="mono">
        {tr('元の値')}: {c.base}
      </small>
      <label className="row">
        <input type="radio" name={c.path} checked={value === 'ours'} onChange={() => onPick('ours')} />
        <span>
          {tr('「{to}」のまま', { to })}: <span className="mono">{c.ours}</span>
        </span>
      </label>
      <label className="row">
        <input type="radio" name={c.path} checked={value === 'theirs'} onChange={() => onPick('theirs')} />
        <span>
          {tr('「{from}」を取り込む', { from })}: <span className="mono">{c.theirs}</span>
        </span>
      </label>
    </div>
  )
}

type Tab = 'changes' | 'history' | 'branches'
const when = (at: number) => new Date(at).toLocaleString()

// The panel of the button at the bottom right: the changes (commit, push, pull), the commits made in this browser, and the branches.
export function BranchPanel({ sync, current, onOpen, onClose }: { sync: Sync; current: Project; onOpen: (p: Project) => void; onClose: () => void }) {
  const [tab, setTab] = useState<Tab>('changes')
  useEffect(() => {
    if (sync.link) sync.check()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const tabs: [Tab, string][] = [
    ['changes', tr('変更')],
    ['history', tr('履歴')],
    ['branches', tr('ブランチ')],
  ]
  return (
    <Modal title={sync.link ? tr('コミット・Push・Pull・ブランチ') : tr('コミット・ブランチ')} wide onClose={onClose}>
      <div className="git-tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {label}
            {id === 'history' && sync.commits.length > 0 ? ` (${sync.commits.length})` : ''}
          </button>
        ))}
      </div>
      {tab === 'changes' && <Changes sync={sync} current={current} />}
      {tab === 'history' && <History sync={sync} onClose={onClose} />}
      {tab === 'branches' &&
        (sync.link ? <Branches sync={sync} current={current} onOpen={onOpen} onClose={onClose} /> : <LocalBranches sync={sync} current={current} onOpen={onOpen} onClose={onClose} />)}
    </Modal>
  )
}

function Changes({ sync, current }: { sync: Sync; current: Project }) {
  const [message, setMessage] = useState('')
  const [err, setErr] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  // Asked once more before the changes are thrown away.
  const [askDiscard, setAskDiscard] = useState(false)
  const [conflicts, setConflicts] = useState<MergeConflictItem[] | null>(null)
  const [choices, setChoices] = useState<Record<string, Choice>>({})
  const viewer = sync.link?.role === 'viewer'
  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    setErr('')
    setNote('')
    try {
      await f()
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : e instanceof Error ? e.message : String(e))
    }
    setBusy(false)
  }
  const pull = (c?: Record<string, Choice>) =>
    run(async () => {
      const r = await sync.pull(c)
      if (r.kind === 'conflicts') {
        setConflicts(r.conflicts ?? [])
        setChoices(c ?? {})
        return
      }
      setConflicts(null)
      setChoices({})
      setNote(
        r.kind === 'same'
          ? tr('サーバーは、取り込み済みと同じです。')
          : r.kind === 'nobase'
            ? tr('サーバーと、このプロジェクトのどちらを残すか、選んでください。')
            : r.kind === 'taken'
              ? tr('サーバーの変更を取り込みました。')
              : tr('サーバーの変更を、マージして取り込みました。'),
      )
    })
  const settled = conflicts ? conflicts.every((c) => choices[c.path]) : false
  // What changed since the server's (or the newest commit).
  const ref = sync.dirty ? (sync.commits[0] && (!sync.base || sync.commits[0].at >= sync.base.at) ? sync.commits[0].project : sync.base?.project) : null
  const diff = ref ? diffToMarkdown(ref, current) : ''
  return (
    <div className="members">
      {err && <div className="err">{err}</div>}
      {note && <div className="ok">{note}</div>}
      <div className="git-state">
        <span className={sync.dirty ? 'warn' : ''}>{sync.dirty ? tr('コミットしていない変更があります') : tr('コミットしていない変更はありません')}</span>
        {sync.link && <span className={sync.ahead ? 'warn' : ''}>{tr('Pushしていないコミット: {n}', { n: sync.ahead })}</span>}
        {sync.link && <span className={sync.behind ? 'warn' : ''}>{sync.behind ? tr('サーバーに新しい変更があります(Pull で取り込めます)') : tr('サーバーに新しい変更は見つかっていません')}</span>}
      </div>
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          run(async () => {
            await sync.commit(message)
            setMessage('')
          })
        }}
      >
        <input
          type="text"
          value={message}
          placeholder={tr('コミットのメッセージ(例: 決済テーブルを追加)')}
          onChange={(e) => setMessage(e.target.value)}
          style={{ flex: 1 }}
          disabled={!sync.dirty || viewer}
        />
        <button className="btn primary" type="submit" disabled={busy || !sync.dirty || viewer}>
          {tr('コミット')}
        </button>
      </form>
      {sync.dirty && !viewer && (
        <div className="row">
          {askDiscard ? (
            <>
              <small className="warn" style={{ flex: 1 }}>
                {tr('コミットしていない変更を、すべて捨てます。元に戻せません。')}
              </small>
              <button className="btn" disabled={busy} onClick={() => setAskDiscard(false)}>
                {tr('やめる')}
              </button>
              <button
                className="btn danger"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await sync.discardChanges()
                    setAskDiscard(false)
                    setNote(tr('コミットの時点に戻しました。'))
                  })
                }
              >
                {tr('変更を捨てる')}
              </button>
            </>
          ) : (
            <button className="btn" disabled={busy} title={tr('コミットしていない変更をすべて捨てて、最後のコミットの状態に戻します(git reset --hard)')} onClick={() => setAskDiscard(true)}>
              {tr('変更を取り消す…')}
            </button>
          )}
        </div>
      )}
      {sync.link && (
        <>
          <div className="row">
            <button
              className="btn"
              disabled={busy || sync.dirty || sync.ahead === 0 || viewer}
              title={tr('新しいコミットを、サーバーへ送ります')}
              onClick={() => run(() => sync.push().then(() => setNote(tr('サーバーへ送りました。'))))}
            >
              {tr('Push')}
              {sync.ahead ? ` ↑${sync.ahead}` : ''}
            </button>
            <button className="btn" disabled={busy || sync.dirty} title={tr('サーバーの変更を、取り込みます(両方に変更があればマージします)')} onClick={() => pull()}>
              {tr('Pull')}
              {sync.behind ? ' ↓' : ''}
            </button>
          </div>
          {sync.dirty && <small className="dim">{tr('Push と Pull は、コミットしてからできます。')}</small>}
        </>
      )}
      {conflicts && (
        <>
          <div className="err">{tr('両方が変えていた物が{n}件あります。1件ずつ選んでください。', { n: conflicts.length })}</div>
          {conflicts.map((c) => (
            <Conflict key={c.path} c={c} from={tr('サーバー')} to={tr('このプロジェクト')} value={choices[c.path]} onPick={(v) => setChoices((x) => ({ ...x, [c.path]: v }))} />
          ))}
          <div className="row">
            <button className="btn" onClick={() => setConflicts(null)}>
              {tr('やめる')}
            </button>
            <button className="btn primary" disabled={busy || !settled} onClick={() => pull(choices)}>
              {tr('選んだとおりにマージする')}
            </button>
          </div>
        </>
      )}
      {diff && (
        <>
          <b>{tr('コミットしていない変更')}</b>
          <pre className="diff-md">
            {diff.split('\n').map((l, i) => (
              <div key={i} className={lineClass(l)}>
                {l || ' '}
              </div>
            ))}
          </pre>
        </>
      )}
    </div>
  )
}

function History({ sync, onClose }: { sync: Sync; onClose: () => void }) {
  const [err, setErr] = useState('')
  const [ask, setAsk] = useState<string | null>(null)
  const pushedAt = sync.base?.at ?? 0
  return (
    <div className="members">
      <small className="dim">{tr('このブラウザに残るコミットです(新しい方から。最大{n}件)。サーバー側の履歴(保存点)とは別です。', { n: 50 })}</small>
      {err && <div className="err">{err}</div>}
      <div className="plist scroll">
        {sync.commits.length === 0 && <small className="dim">{tr('まだコミットがありません')}</small>}
        {sync.commits.map((c: Commit) => (
          <div key={c.id} className="prow">
            <div className="info">
              <b>{c.message}</b>
              <small>{[when(c.at), ...(sync.link ? [c.at <= pushedAt ? tr('Push済み') : tr('未Push')] : [])].join(' / ')}</small>
            </div>
            {ask === c.id ? (
              <>
                <button className="btn" onClick={() => setAsk(null)}>
                  {tr('やめる')}
                </button>
                <button
                  className="btn danger"
                  onClick={() =>
                    sync.restoreCommit(c).then(
                      () => onClose(),
                      (e) => setErr(String(e)),
                    )
                  }
                >
                  {tr('この状態に戻す')}
                </button>
              </>
            ) : (
              <button
                className="btn"
                disabled={sync.dirty}
                title={sync.dirty ? tr('コミットしていない変更があります') : tr('開いているプロジェクトを、このコミットの状態にします')}
                onClick={() => setAsk(c.id)}
              >
                {tr('戻す…')}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
