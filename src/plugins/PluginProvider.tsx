import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Modal } from '../Dialogs'
import { deletePlugin, listPlugins, putPlugin } from '../db'
import { copyText, download, downloadBlob } from '../util'
import { runInSandbox } from './host'
import type { ImportResult, InstalledPlugin, PluginAction, PluginInput, PluginPackage, PluginPermission, PluginResult, PluginTarget } from './types'
import { parseResult } from './validate'
import { tr } from '../i18n'

export interface ActionRef {
  plugin: InstalledPlugin
  action: PluginAction
}

export interface PluginsApi {
  plugins: InstalledPlugin[]
  isEnabled: (id: string) => boolean
  setEnabled: (id: string, on: boolean) => void
  actionsFor: (target: PluginTarget) => ActionRef[]
  // An `import` result is handed to opts.onImport (with the plugin's name) instead of being shown as text.
  run: (ref: ActionRef, input: PluginInput, opts?: { onImport?: (r: ImportResult, pluginName: string) => void }) => void
  install: (pkg: PluginPackage, source: string, hash: string, granted: PluginPermission[]) => Promise<void>
  remove: (id: string) => Promise<void>
}

const DISABLED_KEY = 'webuml-plugins-disabled'
const readDisabled = (): Set<string> => {
  try {
    return new Set(JSON.parse(localStorage.getItem(DISABLED_KEY) || '[]'))
  } catch {
    return new Set()
  }
}

const NONE: PluginsApi = {
  plugins: [],
  isEnabled: () => false,
  setEnabled: () => {},
  actionsFor: () => [],
  run: () => {},
  install: async () => {},
  remove: async () => {},
}
const PluginsContext = createContext<PluginsApi>(NONE)
export const usePlugins = () => useContext(PluginsContext)

type Status = { kind: 'busy'; progress?: number } | { kind: 'done'; plugin: InstalledPlugin; result: PluginResult } | { kind: 'error'; plugin: InstalledPlugin; message: string } | null

export function PluginProvider({ children }: { children: ReactNode }) {
  const [stored, setStored] = useState<InstalledPlugin[]>([])
  const [disabled, setDisabled] = useState<Set<string>>(readDisabled)
  const [status, setStatus] = useState<Status>(null)

  useEffect(() => {
    listPlugins()
      .then(setStored)
      .catch(() => {
        /* IndexedDB unavailable: only the built-in plugins */
      })
  }, [])

  const plugins = stored
  const isEnabled = useCallback((id: string) => !disabled.has(id), [disabled])
  const setEnabled = useCallback((id: string, on: boolean) => {
    setDisabled((prev) => {
      const next = new Set(prev)
      if (on) next.delete(id)
      else next.add(id)
      try {
        localStorage.setItem(DISABLED_KEY, JSON.stringify([...next]))
      } catch {
        /* ignore */
      }
      return next
    })
  }, [])

  const actionsFor = useCallback(
    (target: PluginTarget): ActionRef[] => plugins.filter((p) => !disabled.has(p.pkg.id)).flatMap((plugin) => plugin.pkg.contributes.filter((a) => a.target === target).map((action) => ({ plugin, action }))),
    [plugins, disabled],
  )

  const run = useCallback((ref: ActionRef, input: PluginInput, opts?: { onImport?: (r: ImportResult, pluginName: string) => void }) => {
    setStatus({ kind: 'busy' })
    runInSandbox(ref.plugin.pkg.code, input, {
      network: ref.plugin.granted.includes('network'),
      timeoutMs: (ref.action.timeout ?? 10) * 1000,
      onProgress: (progress) => setStatus((s) => (s?.kind === 'busy' ? { kind: 'busy', progress } : s)),
    })
      .then((raw) => {
        const result = parseResult(raw)
        if (result.type === 'import') {
          if (!opts?.onImport) throw new Error(tr('ここでは取り込み結果を受け取れません'))
          setStatus(null)
          opts.onImport(result, ref.plugin.pkg.name)
        } else setStatus({ kind: 'done', plugin: ref.plugin, result })
      })
      .catch((e) => setStatus({ kind: 'error', plugin: ref.plugin, message: e instanceof Error ? e.message : String(e) }))
  }, [])

  const install = useCallback(async (pkg: PluginPackage, source: string, hash: string, granted: PluginPermission[]) => {
    const item: InstalledPlugin = { pkg, source, hash, granted, installedAt: Date.now() }
    await putPlugin(item)
    setStored((prev) => [...prev.filter((p) => p.pkg.id !== pkg.id), item])
  }, [])
  const remove = useCallback(async (id: string) => {
    await deletePlugin(id)
    setStored((prev) => prev.filter((p) => p.pkg.id !== id))
  }, [])

  const api = useMemo<PluginsApi>(() => ({ plugins, isEnabled, setEnabled, actionsFor, run, install, remove }), [plugins, isEnabled, setEnabled, actionsFor, run, install, remove])
  return (
    <PluginsContext.Provider value={api}>
      {children}
      {status?.kind === 'busy' && (
        <div className="toast" role="status">
          {tr('プラグインを実行中…')}{status.progress !== undefined && ` ${Math.round(status.progress * 100)}%`}
        </div>
      )}
      {status && status.kind !== 'busy' && <ResultDialog status={status} onClose={() => setStatus(null)} />}
    </PluginsContext.Provider>
  )
}

function ResultDialog({ status, onClose }: { status: Exclude<Status, { kind: 'busy' } | null>; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  if (status.kind === 'error')
    return (
      <Modal title={tr('{name}: エラー', { name: tr(status.plugin.pkg.name) })} onClose={onClose}>
        <p className="plugin-error">{status.message}</p>
      </Modal>
    )
  const r = status.result
  if (r.type === 'import') return null
  const fileName = r.type === 'file' ? r.filename : (r.filename ?? 'output.txt')
  const mime = r.type === 'file' ? r.mime : 'text/plain'
  const binary = r.type === 'file' && r.base64 !== undefined
  const text = r.text ?? ''
  const save = () => {
    if (binary) {
      const bin = atob((r as { base64: string }).base64)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      downloadBlob(fileName, new Blob([bytes], { type: mime }))
    } else download(fileName, text, mime)
  }
  return (
    <Modal title={`${tr(status.plugin.pkg.name)}${r.type === 'text' && r.title ? `: ${r.title}` : ''}`} onClose={onClose}>
      {r.type === 'file' && (
        <p className="dim">
          {tr('ファイルを作りました')}: {r.filename}
          {r.summary ? `(${r.summary})` : ''}
        </p>
      )}
      {r.type === 'text' && r.notes && r.notes.length > 0 && (
        <ul className="plugin-notes">
          {r.notes.map((n, i) => (
            <li key={i} className={n.startsWith(tr('＋')) ? 'add' : n.startsWith(tr('－')) ? 'remove' : n.startsWith('⚠') ? 'warn' : undefined}>
              {n}
            </li>
          ))}
        </ul>
      )}
      {!binary && (
        <pre className="plugin-out mono" data-lang={r.type === 'text' ? r.language : undefined}>
          {text.length > 20_000 ? tr('{n}\n…(以降は省略。コピー・ダウンロードでは全文)', { n: text.slice(0, 20_000) }) : text}
        </pre>
      )}
      <div className="row">
        {!binary && (
          <button
            className="btn"
            onClick={async () => {
              setCopied(await copyText(text))
              setTimeout(() => setCopied(false), 1500)
            }}
          >
            {copied ? tr('コピーしました') : tr('コピー')}
          </button>
        )}
        <button className="btn primary" onClick={save}>
          {tr('ダウンロード')}
        </button>
      </div>
    </Modal>
  )
}
