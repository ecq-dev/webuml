import { useEffect, useState } from 'react'
import { Modal } from '../Dialogs'
import { lang, tr } from '../i18n'
import { ApiError, type Snapshot } from './api'
import type { Sync } from './useSync'

// Named snapshots of the open project (on the server): the design at the time it was implemented, say. What changed since is read as a diff (a person checks it,
// and an AI reads the same through MCP), and the project can go back to a snapshot (the state before is kept as an automatic snapshot, so it can be undone).
type Role = 'owner' | 'editor' | 'viewer'
type View = { snapshot: Snapshot; markdown: string; restore: boolean }

const lineClass = (l: string) => (/^\s*- \+ /.test(l) || /^\s{4}\+ /.test(l) ? 'diff-add' : /^\s*- - /.test(l) || /^\s{4}- /.test(l) ? 'diff-del' : /^\s*- ~ /.test(l) || /^\s{4}~ /.test(l) ? 'diff-chg' : '')

export function SnapshotsSection({ sync, role }: { sync: Sync; role: Role }) {
  const [list, setList] = useState<Snapshot[] | null>(null)
  const [label, setLabel] = useState('')
  const [note, setNote] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [view, setView] = useState<View | null>(null)
  const [copied, setCopied] = useState(false)
  const load = () => sync.snapshots().then(setList, (e) => setErr(e instanceof ApiError ? e.message : String(e)))
  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const guard = async (f: () => Promise<void>) => {
    setBusy(true)
    setErr('')
    try {
      await f()
    } catch (e) {
      setErr(e instanceof ApiError ? (e.status === 409 ? tr('保存し直してください。ほかの人が、先に保存しました') + ` (${e.message})` : e.message) : String(e))
    }
    setBusy(false)
  }
  const show = (v: Snapshot, restore: boolean) =>
    guard(async () => {
      const d = await sync.snapshotDiff(v.id)
      setView({ snapshot: v, markdown: d.markdown, restore })
    })
  const when = (v: Snapshot) => new Date(v.createdAt).toLocaleString(lang)
  const named = list?.filter((v) => !v.auto) ?? []
  const autos = list?.filter((v) => v.auto) ?? []
  const row = (v: Snapshot) => (
    <div key={v.id} className="prow">
      <div className="info">
        <b>{v.label}</b>
        <small className="mono">
          {when(v)}
          {v.createdBy ? ` / ${v.createdBy}` : ''}
        </small>
        {v.note && <small>{v.note}</small>}
      </div>
      <button className="btn" disabled={busy} onClick={() => show(v, false)}>
        {tr('現在との差分')}
      </button>
      {role !== 'viewer' && (
        <button className="btn" disabled={busy} onClick={() => show(v, true)}>
          {tr('この保存点に戻す')}
        </button>
      )}
      {role === 'owner' && (
        <button
          className="btn danger"
          disabled={busy}
          onClick={() =>
            guard(async () => {
              await sync.deleteSnapshot(v.id)
              await load()
            })
          }
        >
          {tr('削除')}
        </button>
      )}
    </div>
  )
  return (
    <>
      <h5>{tr('保存点')}</h5>
      <small className="dim">{tr('実装やリリースが終わった時点の設計を、名前をつけて残します。あとで、何が変わったかを見たり、その保存点に戻したりできます。AIアプリ(MCP)も、同じ差分を読んで、直す範囲とテストの範囲を絞れます。')}</small>
      {err && <div className="err">{err}</div>}
      {role !== 'viewer' && (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault()
            guard(async () => {
              await sync.saveSnapshot(label.trim(), note.trim())
              setLabel('')
              setNote('')
              await load()
            })
          }}
        >
          <input type="text" value={label} placeholder={tr('保存点の名前(例: v1.2 リリース済み)')} onChange={(e) => setLabel(e.target.value)} style={{ flex: 1 }} />
          <input type="text" value={note} placeholder={tr('メモ(任意)')} onChange={(e) => setNote(e.target.value)} style={{ flex: 1 }} />
          <button className="btn" type="submit" disabled={busy || !label.trim()}>
            {tr('保存点を作る')}
          </button>
        </form>
      )}
      <div className="plist">
        {list?.length === 0 && <small className="dim">{tr('まだ保存点がありません')}</small>}
        {named.map(row)}
      </div>
      {autos.length > 0 && (
        <details>
          <summary>{tr('自動で残した保存点({n})', { n: autos.length })}</summary>
          <small className="dim">{tr('「この保存点に戻す」の直前の状態です。新しい10件だけ残ります。')}</small>
          <div className="plist">{autos.map(row)}</div>
        </details>
      )}
      <small className="dim">{tr('保存点には、プロジェクトの内容がそのまま入ります。サーバーに送られた内容が、保存点になります。')}</small>
      {view && (
        <Modal title={view.restore ? tr('「{name}」に戻す', { name: view.snapshot.label }) : tr('「{name}」からの変更', { name: view.snapshot.label })} wide onClose={() => setView(null)}>
          <div className="members">
            {view.restore && <div className="err">{tr('戻すと、次の変更が失われます(戻す前の状態は、自動の保存点として残ります)。')}</div>}
            <pre className="diff-md">
              {view.markdown.split('\n').map((l, i) => (
                <div key={i} className={lineClass(l)}>
                  {l || ' '}
                </div>
              ))}
            </pre>
            <div className="row">
              <button
                className="btn"
                onClick={() => {
                  navigator.clipboard?.writeText(view.markdown).catch(() => {})
                  setCopied(true)
                  window.setTimeout(() => setCopied(false), 1500)
                }}
              >
                {copied ? tr('コピーしました') : tr('コピー')}
              </button>
              {view.restore && (
                <button
                  className="btn danger"
                  disabled={busy}
                  onClick={() =>
                    guard(async () => {
                      await sync.restoreSnapshot(view.snapshot.id)
                      setView(null)
                      await load()
                    })
                  }
                >
                  {tr('この保存点に戻す')}
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
