import { useEffect, useMemo, useState } from 'react'
import { lang, tr } from '../i18n'
import { ApiError, cleanUrl, client, type ApiToken, type Server } from './api'

// The token of a person's account for an AI app (Claude Code, Claude Desktop...): the app then reads and changes the projects saved on the server
// through the MCP endpoint of the server (server/src/mcp.ts). The token is shown once, when it is made.
export function McpSection({ server }: { server: Server }) {
  const api = useMemo(() => client(), [])
  const [tokens, setTokens] = useState<ApiToken[] | null>(null)
  const [name, setName] = useState('')
  const [scope, setScope] = useState<'read' | 'write'>('write')
  const [made, setMade] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [copied, setCopied] = useState('')
  const endpoint = `${cleanUrl(server.url)}/api/mcp`
  const load = () => api.tokens(server).then(setTokens, (e) => setErr(e instanceof ApiError ? e.message : String(e)))
  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server.token])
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
  const copy = (text: string, key: string) => {
    navigator.clipboard?.writeText(text).catch(() => {})
    setCopied(key)
    window.setTimeout(() => setCopied(''), 1500)
  }
  const command = `claude mcp add --transport http webuml ${endpoint} --header "Authorization: Bearer ${made ?? ''}"`
  return (
    <>
      <small className="dim">
        {tr(
          'Claude Code や Claude Desktop など、お使いのAIアプリから、サーバーに保存したプロジェクトを操作できます。トークンを作って、AIアプリに設定してください。人は、WebUMLで同じプロジェクトを開いて、見直せます。',
        )}
      </small>
      {err && <div className="err">{err}</div>}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          guard(async () => {
            const t = await api.createToken(server, name.trim() || 'AI', scope)
            setMade(t.token)
            setName('')
            await load()
          })
        }}
      >
        <input type="text" value={name} placeholder={tr('トークンの名前(例: Claude Code)')} onChange={(e) => setName(e.target.value)} style={{ flex: 1 }} />
        <select value={scope} onChange={(e) => setScope(e.target.value === 'read' ? 'read' : 'write')} aria-label={tr('権限')} style={{ width: 'auto', flex: '0 0 auto' }}>
          <option value="write">{tr('読み書きできる')}</option>
          <option value="read">{tr('読み取りのみ')}</option>
        </select>
        <button className="btn" type="submit" disabled={busy}>
          {tr('トークンを作る')}
        </button>
      </form>
      {made && (
        <div className="mcp-made">
          <small>{tr('作ったトークン(この画面を閉じると、もう見られません)')}</small>
          <div className="row">
            <input type="text" readOnly value={made} className="mono" style={{ flex: 1 }} onFocus={(e) => e.target.select()} />
            <button className="btn" type="button" onClick={() => copy(made, 'token')}>
              {copied === 'token' ? tr('コピーしました') : tr('コピー')}
            </button>
          </div>
          <small>{tr('Claude Code では、次のコマンドを実行します')}</small>
          <div className="row">
            <input type="text" readOnly value={command} className="mono" style={{ flex: 1 }} onFocus={(e) => e.target.select()} />
            <button className="btn" type="button" onClick={() => copy(command, 'command')}>
              {copied === 'command' ? tr('コピーしました') : tr('コピー')}
            </button>
          </div>
          <small>
            {tr('接続先(URL)')}: <span className="mono">{endpoint}</span>
          </small>
        </div>
      )}
      <div className="plist">
        {tokens?.length === 0 && <small className="dim">{tr('まだトークンがありません')}</small>}
        {tokens?.map((t) => (
          <div key={t.id} className="prow">
            <div className="info">
              <b>{t.name || 'AI'}</b>
              <small className="mono">
                {t.scope === 'read' ? tr('読み取りのみ') : tr('読み書きできる')} / {new Date(t.created_at).toLocaleDateString(lang)} /{' '}
                {t.used_at ? tr('最後の使用: {when}', { when: new Date(t.used_at).toLocaleString(lang) }) : tr('未使用')}
              </small>
            </div>
            <button
              className="btn danger"
              disabled={busy}
              onClick={() =>
                guard(async () => {
                  await api.deleteToken(server, t.id)
                  await load()
                })
              }
            >
              {tr('削除')}
            </button>
          </div>
        ))}
      </div>
      <small className="dim">{tr('AIアプリは、このトークンでプロジェクトの内容を読みます。内容は、そのAIアプリの提供元に渡ります。信頼できるアプリにだけ設定してください。')}</small>
    </>
  )
}
