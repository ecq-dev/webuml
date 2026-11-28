import { useEffect, useState } from 'react'
import { Modal } from '../Dialogs'
import { usePlugins } from './PluginProvider'
import type { InstalledPlugin, PluginPackage } from './types'
import { parsePackage } from './validate'
import { tr } from '../i18n'

const sha256 = async (text: string) => {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return '' // not a secure context
  }
}

const TARGET_LABEL: Record<string, string> = { entity: tr('テーブル'), column: tr('カラム'), diagram: tr('図'), project: tr('プロジェクト'), system: tr('ヘッダー') }

interface StoreEntry {
  id: string
  name: string
  version: string
  author?: string
  description?: string
  targets?: string[]
  url: string
}
const STORE_URL = new URL('plugins/marketstore.json', document.baseURI).href

interface Pending {
  pkg: PluginPackage
  source: string
  hash: string
  existing?: InstalledPlugin
}

export function PluginsDialog({ onClose }: { onClose: () => void }) {
  const { plugins, isEnabled, setEnabled, install, remove } = usePlugins()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [allowNet, setAllowNet] = useState(false)
  const [askRemove, setAskRemove] = useState<string | null>(null)

  const [store, setStore] = useState<StoreEntry[] | null>(null)
  const [storeErr, setStoreErr] = useState('')
  useEffect(() => {
    let live = true
    fetch(STORE_URL, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((j) => {
        const list: unknown[] = Array.isArray(j?.plugins) ? j.plugins : []
        const items = list.flatMap((x): StoreEntry[] => {
          const o = x as Record<string, unknown>
          if (typeof o?.id !== 'string' || typeof o.name !== 'string' || typeof o.file !== 'string') return []
          return [{ id: o.id, name: o.name, version: String(o.version ?? ''), author: typeof o.author === 'string' ? o.author : undefined, description: typeof o.description === 'string' ? o.description : undefined, targets: Array.isArray(o.targets) ? o.targets.map(String) : undefined, url: new URL(o.file, STORE_URL).href }]
        })
        if (live) setStore(items)
      })
      .catch(() => live && setStoreErr(tr('マーケットストアの一覧を取得できませんでした(オフラインのときは、インストール済みのプラグインだけ使えます)')))
    return () => {
      live = false
    }
  }, [])

  const review = async (text: string, source: string) => {
    try {
      const pkg = parsePackage(JSON.parse(text))
      setAllowNet(false)
      setPending({ pkg, source, hash: await sha256(pkg.code), existing: plugins.find((p) => p.pkg.id === pkg.id) })
      setErr('')
    } catch (e) {
      setErr(e instanceof SyntaxError ? tr('JSON として読めませんでした') : e instanceof Error ? e.message : tr('読み込めませんでした'))
    }
  }
  const fetchUrl = async (u: string) => {
    setBusy(true)
    setErr('')
    try {
      const res = await fetch(u, { cache: 'no-store' })
      if (!res.ok) throw new Error(tr('取得できませんでした(HTTP {status})', { status: res.status }))
      await review(await res.text(), u)
    } catch (e) {
      setErr(e instanceof TypeError ? tr('取得できませんでした。URL を確認してください(配布元が CORS を許可している必要があります)') : e instanceof Error ? e.message : tr('取得できませんでした'))
    }
    setBusy(false)
  }

  if (pending) {
    const { pkg, existing } = pending
    const wantsNet = pkg.permissions.includes('network')
    return (
      <Modal title={existing ? tr('プラグインを更新') : tr('プラグインを追加')} onClose={() => setPending(null)}>
        <div className="plugin-card">
          <b>{tr(pkg.name)}</b> <span className="dim mono">v{pkg.version}</span>
          {existing && <span className="dim"> ({tr('今の版')}: v{existing.pkg.version})</span>}
          {pkg.author && <div className="dim">{tr('作者')}: {pkg.author}</div>}
          {pkg.description && <p>{tr(pkg.description)}</p>}
          <small>{tr('追加されるアイコン')}</small>
          <ul className="plugin-actions">
            {pkg.contributes.map((a) => (
              <li key={a.id}>
                {a.target === 'system' ? tr('ヘッダーのアイコン') : a.scope === 'project' ? tr('ER図のヘッダーのアイコン(プロジェクト全体)') : tr('{n}を選んだとき', { n: TARGET_LABEL[a.target] })}: <b>{tr(a.label)}</b>
              </li>
            ))}
          </ul>
          <small>{tr('権限')}</small>
          {wantsNet ? (
            <label className="chk">
              <input type="checkbox" checked={allowNet} onChange={(e) => setAllowNet(e.target.checked)} />
              {tr('ネットワーク通信を許可する(渡したテーブル情報を外部へ送れるようになります)')}
            </label>
          ) : (
            <p className="dim">{tr('通信しません。渡されたテーブル情報の処理だけを行います')}</p>
          )}
          <details>
            <summary>
              {tr('コードを見る')} {pending.hash && <span className="mono dim">(SHA-256 {pending.hash.slice(0, 12)}…)</span>}
            </summary>
            <pre className="plugin-out mono">{pkg.code}</pre>
          </details>
          <p className="warn-inline">{tr('配布元が信頼できるか確認してください。プラグインは隔離して実行され、図のデータへ直接さわれませんが、渡した内容は処理されます。')}</p>
        </div>
        <div className="row">
          <button className="btn" onClick={() => setPending(null)}>
            {tr('やめる')}
          </button>
          <button
            className="btn primary"
            onClick={async () => {
              await install(pkg, pending.source, pending.hash, wantsNet && allowNet ? ['network'] : [])
              setPending(null)
            }}
          >
            {existing ? tr('更新する') : tr('追加する')}
          </button>
        </div>
      </Modal>
    )
  }

  return (
    <Modal title={tr('プラグインマーケットストア')} onClose={onClose}>
      {!plugins.length && <p className="dim">{tr('インストール済みのプラグインはありません。下の一覧から入れてください')}</p>}
      <ul className="plugin-list">
        {plugins.map((p) => (
          <li key={p.pkg.id}>
            <div className="plugin-head">
              <b>{tr(p.pkg.name)}</b>
              <span className="dim mono">v{p.pkg.version}</span>
              {p.builtin && <span className="placed">{tr('組み込み')}</span>}
              {p.granted.includes('network') && <span className="placed">{tr('通信可')}</span>}
              <span className="sp" />
              <label className="chk">
                <input type="checkbox" checked={isEnabled(p.pkg.id)} onChange={(e) => setEnabled(p.pkg.id, e.target.checked)} />
                {tr('有効')}
              </label>
            </div>
            {p.pkg.description && <div className="dim">{tr(p.pkg.description)}</div>}
            <div className="dim">{[...new Set(p.pkg.contributes.map((a) => TARGET_LABEL[a.target]))].join(' / ')} {tr('向け')}</div>
            {!p.builtin && (
              <div className="row">
                {p.source && (
                  <button className="btn" disabled={busy} onClick={() => fetchUrl(p.source)}>
                    {tr('更新を確認')}
                  </button>
                )}
                <span className="sp" />
                {askRemove === p.pkg.id ? (
                  <>
                    <button className="btn" onClick={() => setAskRemove(null)}>
                      {tr('やめる')}
                    </button>
                    <button
                      className="btn danger"
                      onClick={async () => {
                        await remove(p.pkg.id)
                        setAskRemove(null)
                      }}
                    >
                      {tr('削除する')}
                    </button>
                  </>
                ) : (
                  <button className="btn danger" onClick={() => setAskRemove(p.pkg.id)}>
                    {tr('削除')}
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {storeErr && <p className="plugin-error">{storeErr}</p>}
      {!store && !storeErr && <p className="dim">{tr('読み込み中…')}</p>}
      {store && (
        <ul className="plugin-list">
          {store.flatMap((e) => {
            const have = plugins.find((p) => p.pkg.id === e.id)
            const upd = have && have.pkg.version !== e.version
            if (have && !upd) return [] // 入れ済みは上の一覧に出ている
            return [
              <li key={e.id}>
                <div className="plugin-head">
                  <b>{tr(e.name)}</b>
                  <span className="dim mono">v{e.version}</span>
                  <span className="sp" />
                  <button className="btn" disabled={busy} onClick={() => fetchUrl(e.url)}>
                    {upd ? tr('更新') : tr('インストール')}
                  </button>
                </div>
                {e.description && <div className="dim">{tr(e.description)}</div>}
                <div className="dim">
                  {e.author && `${e.author} / `}
                  {[...new Set((e.targets ?? []).map((t) => TARGET_LABEL[t] ?? t))].join(' / ')}
                </div>
              </li>,
            ]
          })}
        </ul>
      )}
      {err && <p className="plugin-error">{err}</p>}
    </Modal>
  )
}
