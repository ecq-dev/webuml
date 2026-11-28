import { useState } from 'react'
import { Modal } from '../Dialogs'
import { tr } from '../i18n'
import { ApiError, cleanUrl, isUnverified } from './api'
import { getPending, setPending } from './store'
import type { Sync } from './useSync'

export const ROLE = (r: string) => (r === 'owner' ? tr('所有者') : r === 'editor' ? tr('編集可') : tr('閲覧のみ'))
const messageOf = (e: unknown) => {
  if (e instanceof ApiError) {
    if (e.status === 0) return tr('サーバーに接続できません。URLとネットワークを確かめてください')
    // The reason the server names (`code`); an older server without it falls back to the status.
    const byCode: Record<string, string> = {
      bad_login: tr('メールアドレスかパスワードが違います'),
      invite_needed: tr('招待コードが必要です(管理者に発行してもらってください)'),
      invite_other_email: tr('この招待コードは、別のメールアドレスあてです'),
      email_taken: tr('このメールアドレスは登録済みです'),
      bad_code: tr('コードが違います'),
      code_expired: tr('コードの有効期限が切れました。「コードを再送」を押してください'),
      too_many_codes: tr('コードを何度も間違えました。「コードを再送」で新しいコードを受け取ってください'),
      too_soon: tr('コードは1分に1回まで送れます。少し待ってから押してください'),
      mail_failed: tr('メールを送れませんでした。しばらくしてからもう一度お試しください'),
      too_many_logins: tr('ログインの失敗が続いたため、1分ほど待ってからお試しください'),
    }
    if (e.code && byCode[e.code]) return byCode[e.code]
    if (e.status === 401) return byCode.bad_login
    if (e.status === 403) return byCode.invite_needed
    if (e.status === 409) return byCode.email_taken
    return e.message
  }
  return e instanceof Error ? e.message : String(e)
}

// How to settle a project that someone else has saved to the server while it was open here.
export function ConflictActions({ sync, onDone }: { sync: Sync; onDone?: () => void }) {
  const [err, setErr] = useState('')
  const run = (f: () => Promise<void>) => async () => {
    try {
      await f()
      onDone?.()
    } catch (e) {
      setErr(messageOf(e))
    }
  }
  return (
    <>
      <p>{tr('このプロジェクトは、開いたあとにサーバーで別の人が(または別の端末で)保存しました。どちらを残しますか。')}</p>
      {err && <div className="err">{err}</div>}
      <div className="plist">
        <div className="prow">
          <div className="info">
            <b>{tr('サーバーの版を開く')}</b>
            <small>{tr('この端末で、まだ送っていない変更は消えます')}</small>
          </div>
          <button className="btn" onClick={run(sync.useServer)}>
            {tr('開く')}
          </button>
        </div>
        <div className="prow">
          <div className="info">
            <b>{tr('自分の版をコピーとして残し、サーバーの版を開く')}</b>
            <small>{tr('自分の変更は、別のプロジェクト(コピー)として残ります')}</small>
          </div>
          <button className="btn primary" onClick={run(sync.keepCopy)}>
            {tr('コピーを残す')}
          </button>
        </div>
        <div className="prow">
          <div className="info">
            <b>{tr('自分の版で、サーバーを上書きする')}</b>
            <small>{tr('相手の変更は、サーバーから消えます')}</small>
          </div>
          <button className="btn danger" onClick={run(sync.keepMine)}>
            {tr('上書きする')}
          </button>
        </div>
      </div>
    </>
  )
}

export function ConflictDialog({ sync, onClose }: { sync: Sync; onClose: () => void }) {
  return (
    <Modal title={tr('サーバーの変更とぶつかりました')} onClose={onClose}>
      <ConflictActions sync={sync} onDone={onClose} />
    </Modal>
  )
}

// The WebUML server of this service: the address is fixed and not asked. (A build for a test, e.g. the local compose, can set VITE_SERVER_URL.)
export const SERVER_URL: string = import.meta.env.VITE_SERVER_URL || 'https://www.ecq.jp/webuml'
// The administration console (console/): where accounts are made and a forgotten password is set again. Beside the API on the real service; the local one has its own port (VITE_CONSOLE_URL).
export const CONSOLE_URL: string = (import.meta.env.VITE_CONSOLE_URL || `${cleanUrl(SERVER_URL)}/console`).replace(/\/+$/, '')
type Step = 'login' | 'verify'

// Signing in (accounts are made by the administrators, in the console; there is no registering here): once signed in, the screen is the project panel (see ProjectsDialog), where the server's projects and the connection are.
export function ServerDialog({ sync, onClose }: { sync: Sync; onClose: () => void }) {
  const { server } = sync
  const url = server?.url ?? SERVER_URL
  const [email, setEmail] = useState(() => server?.email ?? getPending()?.email ?? '')
  const [password, setPassword] = useState('')
  // Back from the mail app: the code is asked for again, where it was left.
  const [step, setStep] = useState<Step>(() => (!server && getPending() ? 'verify' : 'login'))
  const [code, setCode] = useState('')
  const [notice, setNotice] = useState(() =>
    !server && getPending() ? tr('{email} に送った認証コードを入力してください。届いていないときは「コードを再送」を押してください', { email: getPending()!.email }) : '',
  )
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const guard = async (f: () => Promise<void>) => {
    setBusy(true)
    setErr('')
    try {
      await f()
    } catch (e) {
      setErr(messageOf(e))
    }
    setBusy(false)
  }
  const checkUrl = () => {
    if (!/^https?:\/\//i.test(url.trim())) throw new Error(tr('サーバーのURLは http:// か https:// で始めてください'))
  }
  const askCode = (message: string) => {
    setPending({ url: url.trim(), email: email.trim() })
    setCode('')
    setNotice(message)
    setStep('verify')
  }
  // One button per step: sign in / enter the code (of an account not verified yet, or of a new password).
  const submit = () =>
    guard(async () => {
      checkUrl()
      const mail = email.trim()
      if (step === 'login') {
        try {
          await sync.login(url, mail, password)
        } catch (e) {
          if (isUnverified(e)) return askCode(tr('メールアドレスの認証がまだです。{email} に、新しい認証コードを送りました', { email: mail }))
          throw e
        }
        setPassword('')
      } else if (step === 'verify') {
        await sync.verify(url, mail, code)
        setPending(null)
        setPassword('')
        setCode('')
      }
    })
  const resend = () =>
    guard(async () => {
      checkUrl()
      await sync.resend(url, email.trim())
      setNotice(tr('{email} に、新しい認証コードを送りました', { email: email.trim() }))
    })
  if (!server)
    return (
      <Modal title={step === 'verify' ? tr('メールアドレスの認証') : tr('サーバー')} keep onClose={onClose}>
        <div className="members srv-login">
          <div className="srv-hero">
            <span className="srv-badge" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d={step === 'verify' ? 'M3 6h18v12H3z M3 7l9 6 9-6' : 'M4 4h16v6H4z M4 14h16v6H4z M7 7h.01 M7 17h.01'} />
              </svg>
            </span>
            <b>WebUML</b>
          </div>
          {notice && step === 'verify' && <p className="dim">{notice}</p>}
          {err && <div className="err">{err}</div>}
          <form
            className="plist srv-form"
            onSubmit={(e) => {
              e.preventDefault()
              submit()
            }}
          >
            {step === 'login' && (
              <>
                <label className="field">
                  <span>{tr('メールアドレス')}</span>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" autoFocus={!email} />
                </label>
                <label className="field">
                  <span>{tr('パスワード')}</span>
                  <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" autoFocus={!!email} />
                </label>
              </>
            )}
            {step === 'verify' && (
              <label className="field">
                <span>{tr('認証コード')}</span>
                <input type="text" inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} autoComplete="one-time-code" autoFocus />
              </label>
            )}
            <div className="srv-actions">
              {step === 'login' && (
                <>
                  <button className="btn primary" type="submit" disabled={busy || !email.trim() || !password}>
                    {tr('ログイン')}
                  </button>
                  {/* The password is reset in the administration console (a code is mailed there), which opens in the browser. */}
                  <a className="btn link" href={`${CONSOLE_URL}/forgot`} target="_blank" rel="noopener noreferrer">
                    {tr('パスワードを忘れた')}
                  </a>
                </>
              )}
              {step === 'verify' && (
                <>
                  <button className="btn primary" type="submit" disabled={busy || code.length !== 6}>
                    {tr('認証して始める')}
                  </button>
                  <button className="btn" type="button" disabled={busy} onClick={resend}>
                    {tr('コードを再送')}
                  </button>
                  <button
                    className="btn"
                    type="button"
                    onClick={() => {
                      setPending(null)
                      setStep('login')
                    }}
                  >
                    {tr('ログインに戻る')}
                  </button>
                </>
              )}
            </div>
          </form>
        </div>
      </Modal>
    )

  // Signed in: the account, joining a project with an invitation code, the AI apps.
  return (
    <Modal title={tr('サーバー')} onClose={onClose}>
      <div className="members">
        <ServerConnection sync={sync} />
      </div>
    </Modal>
  )
}

// The account and what is done with it: sign out. Shown in the server panel (the tool bubble's settings). Joining with an invitation code is in the project panel; the tokens for AI apps, in the AI settings.
export function ServerConnection({ sync }: { sync: Sync }) {
  const { server } = sync
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const guard = async (f: () => Promise<void>) => {
    setBusy(true)
    setErr('')
    try {
      await f()
    } catch (e) {
      setErr(messageOf(e))
    }
    setBusy(false)
  }
  if (!server) return null
  return (
    <>
      {err && <div className="err">{err}</div>}
      <div className="prow">
        <div className="info">
          <b>{server.email}</b>
        </div>
        <button className="btn" disabled={busy} onClick={() => guard(sync.logout)}>
          {tr('ログアウト')}
        </button>
      </div>
      {sync.status === 'signedout' && <div className="err">{tr('ログインの有効期限が切れました。もう一度ログインしてください')}</div>}
    </>
  )
}
