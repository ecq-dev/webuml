import { useEffect, useMemo, useRef, useState } from 'react'
import { deleteChatsOf } from '../ai/history'
import { deleteProject, listProjects, putProject } from '../db'
import { Modal, NameForm } from '../Dialogs'
import { lang, tr } from '../i18n'
import { newProject, parseProject } from '../project'
import { FILE_EXT, type Project } from '../types'
import { uid } from '../util'
import type { RemoteProject } from './api'
import { ConflictActions, ROLE } from './ServerDialog'
import { hasBranches, isLocalBranch } from './localBranches'
import { isBranchLink } from './store'
import type { Sync } from './useSync'

// The projects of this browser and of the server in one list: each row says where the project is kept (only in this browser, or also on the server, with the role).
// What is done with a project (open, rename, copy, delete, keep it on the server, its members and snapshots) and the account are here, in one place.
interface Row {
  id: string
  name: string
  local?: Project
  remote?: RemoteProject
  updatedAt: number
}
type Mode = { kind: 'new' } | { kind: 'rename'; id: string } | { kind: 'delete'; id: string }

// A button with only an icon (the name is its tooltip and its label for a screen reader).
const ICON = {
  open: 'M3 6h6l2 2h10v11H3z',
  rename: 'M4 20h4L19 9l-4-4L4 16z M13 7l4 4',
  copy: 'M9 9h11v11H9z M5 15V4h11',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6',
  members: 'M9 11a3 3 0 100-6 3 3 0 000 6z M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5 M17 6a3 3 0 010 5 M21 20c0-2.6-1.6-4.4-4-5.2',
  unlink: 'M10 14l4-4 M8 12l-2 2a3.5 3.5 0 005 5l2-2 M16 12l2-2a3.5 3.5 0 00-5-5l-2 2 M4 4l16 16',
  download: 'M7 18a4 4 0 010-8 5 5 0 019.6-1A4.5 4.5 0 0117 18 M12 10v7 M9 14l3 3 3-3',
  upload: 'M7 18a4 4 0 010-8 5 5 0 019.6-1A4.5 4.5 0 0117 18 M12 17v-6 M9 13l3-3 3 3',
}

function IconBtn({
  label,
  title,
  path,
  onClick,
  disabled,
  primary,
  danger,
}: {
  label: string
  title?: string
  path: string
  onClick: () => void
  disabled?: boolean
  primary?: boolean
  danger?: boolean
}) {
  return (
    <button className={`btn icon-btn${primary ? ' primary' : ''}${danger ? ' danger' : ''}`} title={title ?? label} aria-label={label} disabled={disabled} onClick={onClick}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={path} />
      </svg>
    </button>
  )
}

export function ProjectDialog({
  startNew,
  startServer,
  current,
  sync,
  onOpen,
  onRenameCurrent,
  onSignIn,
  onMembers,
  onClose,
}: {
  startNew?: boolean
  // Open on the list of the server's projects (right after signing in from here).
  startServer?: boolean
  current: Project
  sync: Sync
  // `created`: the project was just made (the app then asks which diagram to start with).
  onOpen: (p: Project, created?: boolean) => void
  onRenameCurrent: (name: string) => void
  onSignIn: () => void
  // Given when the open project is saved on the server: opens the screen for its members.
  onMembers?: () => void
  onClose: () => void
}) {
  const { server, link } = sync
  const [locals, setLocals] = useState<Project[]>([])
  const [remote, setRemote] = useState<RemoteProject[] | null>(null)
  const [mode, setMode] = useState<Mode | null>(startNew ? { kind: 'new' } : null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState<'main' | 'server'>(startServer && sync.server ? 'server' : 'main')
  const [joinCode, setJoinCode] = useState('')
  const [notice, setNotice] = useState('')
  const file = useRef<HTMLInputElement>(null)

  const reload = async () => {
    const all = await listProjects()
    setLocals(all.filter((p) => !isBranchLink(p.id) && !isLocalBranch(p.id)).map((p) => (p.id === current.id ? current : p)))
  }
  const reloadRemote = () => {
    if (!server) return setRemote(null)
    sync.remoteList().then(setRemote, (e) => setErr(e instanceof Error ? e.message : String(e)))
  }
  useEffect(() => {
    reload().catch(() => setErr(tr('プロジェクト一覧を読み込めませんでした')))
    // eslint-disable-next-line
  }, [])
  useEffect(reloadRemote, [server?.token, link?.rev])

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

  // Branches are in the branch panel, not here.
  const rows = useMemo<Row[]>(() => {
    const byId = new Map<string, Row>()
    for (const p of locals) byId.set(p.id, { id: p.id, name: p.name, local: p, updatedAt: p.updatedAt })
    for (const r of remote ?? []) {
      if (r.parentId) continue
      const own = byId.get(r.id)
      byId.set(r.id, own ? { ...own, remote: r } : { id: r.id, name: r.name, remote: r, updatedAt: new Date(r.updatedAt).getTime() })
    }
    return [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt)
  }, [locals, remote])

  const create = async (name: string) => {
    const p = newProject(name)
    await putProject(p)
    onOpen(p, true)
  }
  const rename = async (p: Project, name: string) => {
    if (p.id === current.id) onRenameCurrent(name)
    else await putProject({ ...p, name, updatedAt: Date.now() })
    setMode(null)
    setLocals((l) => l.map((x) => (x.id === p.id ? { ...x, name } : x)))
  }
  const duplicate = async (p: Project) => {
    await putProject({ ...p, id: uid(), name: tr('{name} のコピー', { name: p.name }), updatedAt: Date.now(), createdAt: Date.now() })
    await reload()
  }
  // Deletes the copy in this browser. A project on the server is not deleted from here (only in the console).
  const remove = async (row: Row) => {
    if (hasBranches(row.id)) throw new Error(tr('このプロジェクトから切り出したブランチがあります。先に、ブランチ画面で削除してください'))
    if (row.local) {
      await deleteProject(row.id)
      deleteChatsOf(row.id)
    }
    setMode(null)
    if (row.id === current.id) {
      const rest = (await listProjects()).sort((a, b) => b.updatedAt - a.updatedAt)
      if (rest[0]) onOpen(rest[0])
      else await create(tr('無題'))
    } else {
      await reload()
      reloadRemote()
    }
  }
  const importFile = async (f: File) => {
    try {
      const p = parseProject(await f.text())
      await putProject(p)
      onOpen(p)
    } catch (e) {
      setErr(e instanceof Error ? e.message : tr('読み込めませんでした'))
    }
  }

  const place = (r: Row) => (r.remote ? tr('サーバー({role})', { role: ROLE(r.remote.role) }) : server ? tr('このブラウザのみ(サーバーには未保存)') : tr('このブラウザのみ'))

  return (
    <Modal title={tr('プロジェクト')} wide onClose={onClose}>
      {view === 'server' && server ? (
        <div className="members">
          {err && <div className="err">{err}</div>}
          <section className="pgroup">
            <h4>{tr('サーバープロジェクト')}</h4>
            <div className="prow">
              <div className="info">
                <b>{server.email}</b>
                <small>{tr('サーバーに接続中')}</small>
                {sync.status === 'signedout' && <small className="err">{tr('ログインの有効期限が切れました。もう一度ログインしてください')}</small>}
              </div>
              <button className="btn" disabled={busy} onClick={() => guard(sync.logout)}>
                {tr('ログアウト')}
              </button>
            </div>
            <small className="dim">{tr('サーバーのプロジェクトから、このブラウザに取り出すもの(チェックアウト)を選んでください。')}</small>
            <div className="plist scroll">
              {remote === null && <small className="dim">{tr('サーバーのプロジェクトを読み込み中…')}</small>}
              {remote?.length === 0 && <small className="dim">{tr('サーバーに、参加しているプロジェクトはありません')}</small>}
              {rows
                .filter((r) => r.remote)
                .map((r) => (
                  <div key={r.id} className="pitem">
                    <div className={`prow${r.id === current.id ? ' cur' : ''}`}>
                      <div className="info">
                        <b>
                          {r.name}
                          {r.local && <span className="badge cur-badge">{tr('取得済み')}</span>}
                        </b>
                        <small className="mono">
                          {ROLE(r.remote!.role)}
                          {r.remote!.role !== 'owner' ? ` / ${r.remote!.owner}` : ''} / {new Date(r.remote!.updatedAt).toLocaleString(lang)}
                        </small>
                      </div>
                      <IconBtn
                        label={r.local ? tr('開く') : tr('チェックアウト(このブラウザに取り出す)')}
                        path={r.local ? ICON.open : ICON.download}
                        primary={!r.local}
                        disabled={busy}
                        onClick={() =>
                          r.local
                            ? onOpen(r.local)
                            : guard(async () => {
                                onOpen(await sync.fetchRemote(r.id))
                              })
                        }
                      />
                    </div>
                  </div>
                ))}
            </div>
          </section>
          <section className="pgroup">
            <h5>{tr('招待コードで参加')}</h5>
            <small className="dim">{tr('メールで届いた招待コードを入れると、共有されたプロジェクトに参加できます。')}</small>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault()
                guard(async () => {
                  const r = await sync.accept(joinCode)
                  setJoinCode('')
                  setNotice(tr('プロジェクトに参加しました({role})。下の一覧から取り出せます', { role: ROLE(r.role) }))
                  reloadRemote()
                })
              }}
            >
              <input type="text" value={joinCode} placeholder="inv_…" onChange={(e) => setJoinCode(e.target.value)} autoCapitalize="none" autoCorrect="off" style={{ flex: 1 }} />
              <button className="btn" type="submit" disabled={busy || !joinCode.trim()}>
                {tr('参加する')}
              </button>
            </form>
            {notice && <small className="dim">{notice}</small>}
          </section>
          <div className="row">
            <button className="btn" onClick={() => setView('main')}>
              {tr('プロジェクトの一覧に戻る')}
            </button>
          </div>
        </div>
      ) : (
        <div className="members">
          {err && <div className="err">{err}</div>}

          <section className="pgroup">
            <h4>{tr('プロジェクトの一覧')}</h4>
            <div className="plist scroll">
              {rows
                .filter((r) => r.local)
                .map((r) => {
                  const isCur = r.id === current.id
                  const owner = r.remote?.role === 'owner'
                  return (
                    <div key={r.id} className="pitem">
                      <div className={`prow${isCur ? ' cur' : ''}`}>
                        {mode?.kind === 'rename' && mode.id === r.id && r.local ? (
                          <NameForm initial={r.name} label={tr('変更')} onSubmit={(n) => rename(r.local!, n)} onCancel={() => setMode(null)} />
                        ) : (
                          <>
                            <div className="info">
                              <b>
                                {r.name}
                                {r.remote && (
                                  <span className="badge srv-badge-tag" title={tr('サーバー({role})', { role: ROLE(r.remote.role) })}>
                                    {tr('サーバー')}
                                  </span>
                                )}
                                {isCur && <span className="badge cur-badge">{tr('開いている')}</span>}
                              </b>
                              <small className="mono">
                                {place(r)}
                                {r.remote && !owner ? ` / ${r.remote.owner}` : ''} / {r.local ? tr('図{d} / テーブル{e}', { d: r.local.diagrams.length, e: r.local.entities.length }) + ' / ' : ''}
                                {new Date(r.updatedAt).toLocaleString(lang)}
                              </small>
                              {isCur && <small>{link ? tr('サーバーに保存中({role})。変更は自動で送られます', { role: ROLE(link.role) }) : server ? tr('このブラウザの中だけにあります') : ''}</small>}
                              {isCur && sync.error && <small className="err">{sync.error}</small>}
                            </div>
                            {mode?.kind === 'delete' && mode.id === r.id ? (
                              <>
                                {r.remote && <small className="err">{tr('このブラウザのコピーだけを消します。サーバーのプロジェクトは残ります(サーバーからの削除は、管理画面で行います)。')}</small>}
                                <button className="btn" onClick={() => setMode(null)}>
                                  {tr('やめる')}
                                </button>
                                <button className={`btn${r.remote ? '' : ' danger'}`} disabled={busy} onClick={() => guard(() => remove(r))}>
                                  {r.remote ? tr('ブラウザからだけ削除') : tr('削除する')}
                                </button>
                              </>
                            ) : (
                              <>
                                {!isCur && (
                                  <IconBtn
                                    label={tr('開く')}
                                    path={ICON.open}
                                    disabled={busy}
                                    onClick={() =>
                                      r.local
                                        ? onOpen(r.local)
                                        : guard(async () => {
                                            onOpen(await sync.fetchRemote(r.id))
                                          })
                                    }
                                  />
                                )}
                                {isCur && server && (
                                  <>
                                    {link ? (
                                      <>
                                        {onMembers && <IconBtn label={tr('メンバーの管理')} title={tr('メンバーの権限・別名・削除')} path={ICON.members} onClick={onMembers} />}
                                        <IconBtn label={tr('接続を外す')} path={ICON.unlink} disabled={busy} onClick={sync.disconnect} />
                                      </>
                                    ) : (
                                      <IconBtn
                                        label={tr('サーバーに保存する')}
                                        path={ICON.upload}
                                        primary
                                        disabled={busy}
                                        onClick={() =>
                                          guard(async () => {
                                            await sync.connect()
                                            reloadRemote()
                                          })
                                        }
                                      />
                                    )}
                                  </>
                                )}
                                {r.local && (
                                  <>
                                    <IconBtn label={tr('名前変更')} path={ICON.rename} onClick={() => setMode({ kind: 'rename', id: r.id })} />
                                    <IconBtn label={tr('複製')} path={ICON.copy} onClick={() => duplicate(r.local!)} />
                                  </>
                                )}
                                {r.local && <IconBtn label={tr('削除')} path={ICON.trash} danger onClick={() => setMode({ kind: 'delete', id: r.id })} />}
                              </>
                            )}
                          </>
                        )}
                      </div>
                      {isCur && sync.status === 'conflict' && <ConflictActions sync={sync} />}
                    </div>
                  )
                })}
            </div>
          </section>

          <section className="pgroup">
            <h4>{tr('プロジェクトを追加')}</h4>
            {mode?.kind === 'new' ? (
              <NameForm initial="" label={tr('作成')} onSubmit={create} onCancel={() => setMode(null)} />
            ) : (
              <div className="row">
                <button className="btn primary" onClick={() => setMode({ kind: 'new' })}>
                  {tr('新規プロジェクト')}
                </button>
                <button className="btn" onClick={() => file.current?.click()}>
                  {tr('{ext}を読み込む', { ext: FILE_EXT })}
                </button>
                <button
                  className="btn"
                  onClick={() => (server ? setView('server') : onSignIn())}
                  title={server ? tr('サーバーに接続中({email})', { email: server.email }) : tr('サーバーにログインして、プロジェクトを共有する')}
                >
                  {tr('サーバープロジェクト')}
                </button>
                <input
                  ref={file}
                  type="file"
                  accept={`${FILE_EXT},.json,application/json`}
                  hidden
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (f) importFile(f)
                  }}
                />
              </div>
            )}
          </section>
        </div>
      )}
    </Modal>
  )
}
