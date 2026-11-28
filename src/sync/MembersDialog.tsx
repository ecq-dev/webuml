import { useEffect, useState } from 'react'
import { Modal } from '../Dialogs'
import { tr } from '../i18n'
import type { Project } from '../types'
import { ApiError, type Member, type OpenInvitation } from './api'
import type { Sync } from './useSync'

const ROLE = (r: string) => (r === 'owner' ? tr('所有者(管理者)') : r === 'editor' ? tr('編集できる') : tr('見るだけ'))

// Project administration: the creator (the owner) manages the people who joined by invitation: role, alias, removal, and the invitations still open.
export function MembersDialog({ project, sync, onServer, onClose }: { project: Project; sync: Sync; onServer: () => void; onClose: () => void }) {
  const owner = sync.link?.role === 'owner'
  const [members, setMembers] = useState<Member[] | null>(null)
  const [invites, setInvites] = useState<OpenInvitation[]>([])
  const [aliases, setAliases] = useState<Record<string, string>>({})
  const [askRemove, setAskRemove] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<'editor' | 'viewer'>('editor')
  const [sentTo, setSentTo] = useState('')

  const load = async () => {
    try {
      const m = await sync.members()
      setMembers(m)
      setAliases(Object.fromEntries(m.map((x) => [x.id, x.alias])))
      if (owner) setInvites(await sync.invitations())
    } catch (e) {
      setErr(e instanceof ApiError ? (e.status === 0 ? tr('サーバーに接続できません。URLとネットワークを確かめてください') : e.message) : tr('読み込めませんでした'))
    }
  }
  useEffect(() => {
    if (sync.server && sync.link) load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    setErr('')
    try {
      await f()
      await load()
    } catch (e) {
      setErr(e instanceof ApiError ? e.message : tr('変更できませんでした'))
    }
    setBusy(false)
  }

  // A code for the project is mailed to the address; the person joins with it from the server screen.
  const invite = async () => {
    setBusy(true)
    setErr('')
    setSentTo('')
    try {
      await sync.invite(email.trim(), role)
      setSentTo(email.trim())
      setEmail('')
      await load()
    } catch (e) {
      setErr(
        e instanceof ApiError
          ? e.status === 409
            ? tr('この人は、すでにプロジェクトに参加しています')
            : e.status === 503
              ? tr('招待のメールを送れませんでした。しばらくしてからもう一度試してください')
              : e.status === 0
                ? tr('サーバーに接続できません。URLとネットワークを確かめてください')
                : e.message
          : tr('招待できませんでした'),
      )
    }
    setBusy(false)
  }

  if (!sync.server || !sync.link)
    return (
      <Modal title={tr('プロジェクトの管理')} onClose={onClose}>
        <p className="dim">{tr('メンバーの管理には、サーバーにログインして、このプロジェクトをサーバーに保存してください。')}</p>
        <div className="row">
          <button
            className="btn primary"
            onClick={() => {
              onClose()
              onServer()
            }}
          >
            {tr('サーバーを開く')}
          </button>
        </div>
      </Modal>
    )

  return (
    <Modal title={tr('「{name}」の管理', { name: project.name })} wide onClose={onClose}>
      <div className="members">
        <p className="dim">
          {owner ? tr('プロジェクトを作った人(所有者)が管理者です。参加した人の権限や別名を決め、プロジェクトから外せます。') : tr('このプロジェクトのメンバーです。管理できるのは所有者だけです。')}
        </p>
        {err && <div className="err">{err}</div>}
        <h5>{tr('メンバー')}</h5>
        <div className="plist scroll">
          {members === null && <small className="dim">{tr('読み込み中…')}</small>}
          {members?.map((m) => (
            <div key={m.id} className="prow" style={{ flexWrap: 'wrap', gap: 8 }}>
              <div className="info">
                <b>{m.alias || m.name || m.email}</b>
                <small className="mono">{[m.alias ? m.name : '', m.email].filter(Boolean).join(' / ')}</small>
                {!owner && <small>{ROLE(m.role)}</small>}
              </div>
              {owner && (
                <>
                  <input
                    type="text"
                    value={aliases[m.id] ?? ''}
                    placeholder={tr('別名')}
                    aria-label={tr('別名')}
                    maxLength={100}
                    style={{ width: 130 }}
                    disabled={busy}
                    onChange={(e) => setAliases({ ...aliases, [m.id]: e.target.value })}
                    onBlur={() => (aliases[m.id] ?? '') !== m.alias && run(() => sync.setMember(m.id, { alias: (aliases[m.id] ?? '').trim() }))}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  />
                  {m.role === 'owner' ? (
                    <small>{ROLE('owner')}</small>
                  ) : (
                    <>
                      <select value={m.role} disabled={busy} aria-label={tr('権限')} onChange={(e) => run(() => sync.setMember(m.id, { role: e.target.value as 'editor' | 'viewer' }))}>
                        <option value="editor">{tr('編集できる')}</option>
                        <option value="viewer">{tr('見るだけ')}</option>
                      </select>
                      {askRemove === m.id ? (
                        <>
                          <button className="btn" onClick={() => setAskRemove(null)}>
                            {tr('やめる')}
                          </button>
                          <button
                            className="btn danger"
                            disabled={busy}
                            onClick={() =>
                              run(async () => {
                                await sync.removeMember(m.id)
                                setAskRemove(null)
                              })
                            }
                          >
                            {tr('削除する')}
                          </button>
                        </>
                      ) : (
                        <button className="btn danger" disabled={busy} onClick={() => setAskRemove(m.id)}>
                          {tr('プロジェクトから削除')}
                        </button>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          ))}
        </div>
        {owner && (
          <>
            <h5>{tr('招待中の人')}</h5>
            <div className="plist scroll">
              {invites.length === 0 && <small className="dim">{tr('招待中の人はいません')}</small>}
              {invites.map((i) => (
                <div key={i.code} className="prow">
                  <div className="info">
                    <b>{i.email}</b>
                    <small>
                      {ROLE(i.role)} / {tr('{date} まで有効', { date: new Date(i.expires_at).toLocaleDateString() })}
                    </small>
                  </div>
                  <button className="btn" disabled={busy} onClick={() => run(() => sync.cancelInvitation(i.code))}>
                    {tr('招待を取り消す')}
                  </button>
                </div>
              ))}
            </div>
            <h5>{tr('招待する')}</h5>
            <p className="dim">{tr('入力したメールアドレスに、このプロジェクトへ参加するための招待コードを送ります(7日間有効)。')}</p>
            {sentTo && <div className="ok">{tr('{email} に招待コードを送りました', { email: sentTo })}</div>}
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault()
                invite()
              }}
            >
              <input
                type="email"
                value={email}
                placeholder={tr('招待する人のメールアドレス')}
                aria-label={tr('招待する人のメールアドレス')}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="off"
                style={{ flex: 1, minWidth: 160 }}
              />
              <select value={role} aria-label={tr('権限')} onChange={(e) => setRole(e.target.value as 'editor' | 'viewer')}>
                <option value="editor">{tr('編集できる')}</option>
                <option value="viewer">{tr('見るだけ')}</option>
              </select>
              <button className="btn primary" type="submit" disabled={busy || !email.trim()}>
                {tr('招待コードを送る')}
              </button>
            </form>
          </>
        )}
      </div>
    </Modal>
  )
}
