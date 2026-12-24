import { useEffect, useRef, useState } from 'react'
import type { Commit } from '../diagrams/types'
import { usePlugins } from '../plugins/PluginProvider'
import type { PluginPackage } from '../plugins/types'
import { tr } from '../i18n'
import type { Project } from '../types'
import { runAgent } from './agent'
import { uid } from '../util'
import { MAX_RULES } from '../project'
import { deleteChat, listChats, rulesPrompt, saveChat, titleOf, type Chat } from './history'
import { pluginFromProposal } from './tools'
import { McpSection } from '../sync/McpSection'
import type { Server } from '../sync/api'
import type { Item } from './providers'
import { EMPTY, getAi, keyOf, modelOf, onAiChange, PROVIDERS, setAi, urlOf, usable, type AiConfig, type Provider } from './store'

const TOOL_LABEL: Record<string, () => string> = {
  list_diagrams: () => tr('図の一覧を見る'),
  read_diagram: () => tr('図を読む'),
  create_diagram: () => tr('図を追加'),
  er_apply: () => tr('ER図を更新'),
  class_apply: () => tr('クラス図を更新'),
  sequence_apply: () => tr('シーケンス図を更新'),
  usecase_apply: () => tr('ユースケース図を更新'),
  activity_apply: () => tr('アクティビティ図を更新'),
  state_apply: () => tr('状態遷移図を更新'),
  gitgraph_apply: () => tr('ブランチ履歴図を更新'),
  propose_plugin: () => tr('プラグインを提案'),
}

const sha256 = async (text: string) => {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
  } catch {
    return '' // not a secure context
  }
}
const WHERE: Record<string, () => string> = {
  entity: () => tr('テーブルを選んだときの吹き出し'),
  column: () => tr('カラムを選んだときの吹き出し'),
  diagram: () => tr('図を選んだときのアイコン'),
  project: () => tr('プロジェクトのアイコン'),
  system: () => tr('ヘッダーのアイコン'),
}

// A plugin the AI wrote: the person reads the code and installs it (it runs isolated, with no network).
function ProposalCard({ pkg }: { pkg: PluginPackage }) {
  const plugins = usePlugins()
  const [hash, setHash] = useState('')
  const [err, setErr] = useState('')
  useEffect(() => {
    sha256(pkg.code).then(setHash)
  }, [pkg.code])
  const installed = plugins.plugins.find((p) => p.pkg.id === pkg.id && p.pkg.code === pkg.code)
  const action = pkg.contributes[0]
  return (
    <div className="chat-plugin">
      <b>{pkg.name}</b>
      {pkg.description && <small>{pkg.description}</small>}
      <small>
        {tr('ボタン')}: <b>{action.label}</b>({WHERE[action.target]?.() ?? action.target})
      </small>
      <details>
        <summary>
          {tr('コードを見る')} {hash && <span className="mono dim">(SHA-256 {hash.slice(0, 12)}…)</span>}
        </summary>
        <pre className="plugin-out mono">{pkg.code}</pre>
      </details>
      <small className="dim">{tr('通信せず、渡されたテーブル情報の処理だけを行います。内容を読んでから追加してください。')}</small>
      {err && <div className="err">{err}</div>}
      {installed ? (
        <small>{tr('追加しました(「プラグイン」の画面で確認・削除できます)')}</small>
      ) : (
        <button className="btn primary" onClick={() => plugins.install(pkg, '', hash, []).catch((e) => setErr(e instanceof Error ? e.message : String(e)))}>
          {plugins.plugins.some((p) => p.pkg.id === pkg.id) ? tr('更新する') : tr('追加する')}
        </button>
      )}
    </div>
  )
}

const SAMPLES = () => [tr('ECサイトの注文管理を設計したい'), tr('図書館の貸出システムのデータを考えたい'), tr('社内の勤怠管理システムのクラス設計をしたい')]

const errorText = (e: unknown) => {
  const status = (e as { status?: number })?.status
  if (status === 401 || status === 403) return tr('キーが正しくないか、権限がありません。設定でキーを確かめてください')
  if (status === 402) return tr('利用残高が足りません(サービス側の設定を確かめてください)')
  if (status === 429) return tr('利用が集中しています。少し待ってからもう一度送ってください')
  if (e instanceof TypeError) return tr('サービスに接続できません。ネットワークを確かめてください')
  return e instanceof Error ? e.message : String(e)
}

function Settings({ cfg, server, onDone }: { cfg: AiConfig; server?: Server | null; onDone?: () => void }) {
  const [c, setC] = useState(cfg)
  const spec = PROVIDERS.find((p) => p.id === c.provider)!
  const set = (p: Partial<AiConfig>) => setC((x) => ({ ...x, ...p }))
  return (
    <div className="chat-settings">
      <section className="chat-group">
        <h4>{tr('このアプリのAIチャット')}</h4>
        <p className="dim">{tr('AIと会話しながら、図を設計できます。使うには、お使いのAIサービスのAPIキーが必要です。')}</p>
        <label className="field">
          <span>{tr('AIサービス')}</span>
          <select value={c.provider} onChange={(e) => set({ provider: e.target.value as Provider })}>
            {PROVIDERS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        {c.provider === 'custom' && (
          <label className="field">
            <span>{tr('サービスのアドレス')}</span>
            <input
              type="url"
              value={c.urls?.custom ?? ''}
              placeholder="http://localhost:11434/v1"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              onChange={(e) => set({ urls: { ...c.urls, custom: e.target.value } })}
            />
            <small className="dim">
              {tr('OpenAIと同じ形式(/chat/completions)のAPIのアドレスです。キーが要らないサービスは、キーに適当な文字を入れてください。ブラウザから呼べるよう、サービス側でCORSの許可が必要です。')}
            </small>
          </label>
        )}
        <label className="field">
          <span>{tr('APIキー')}</span>
          <input type="password" value={c.keys[c.provider] ?? ''} placeholder={spec.keyHint} autoComplete="off" onChange={(e) => set({ keys: { ...c.keys, [c.provider]: e.target.value } })} />
        </label>
        {spec.keyUrl && (
          <small className="dim">
            <a href={spec.keyUrl} target="_blank" rel="noopener noreferrer">
              {tr('キーの取得先')}
            </a>
          </small>
        )}
        <label className="field">
          <span>{tr('モデル')}</span>
          <input
            type="text"
            list="ai-models"
            value={modelOf(c)}
            onChange={(e) => set({ models: { ...c.models, [c.provider]: e.target.value.trim() } })}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
          />
          <datalist id="ai-models">
            {spec.models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </datalist>
          <small className="dim">{tr('候補から選ぶか、モデル名をそのまま入力できます')}</small>
        </label>
        <p className="dim warn">{tr('APIキーはローカルブラウザ上のみ保管されます。')}</p>
        <div className="row">
          <button
            className="btn primary"
            disabled={!usable(c)}
            onClick={() => {
              setAi({ ...c, keys: { ...c.keys, [c.provider]: (c.keys[c.provider] ?? '').trim() }, urls: { ...c.urls, custom: (c.urls?.custom ?? '').trim() } })
              onDone?.()
            }}
          >
            {tr('保存')}
          </button>
          {keyOf(cfg) && (
            <button
              className="btn"
              onClick={() => {
                setAi({ ...c, keys: { ...c.keys, [c.provider]: '' } })
                onDone?.()
              }}
            >
              {tr('キーを削除')}
            </button>
          )}
        </div>
      </section>
      <section className="chat-group">
        <h4>{tr('外部のAIアプリとの連携(MCP)')}</h4>
        {server ? <McpSection server={server} /> : <p className="dim">{tr('Claude Code などの外部のAIアプリから使うための設定です。サーバーにログインすると、ここで設定できます。')}</p>}
      </section>
    </div>
  )
}

// The design rules of the project: kept in the project, so the team that shares it shares them too.
function Rules({ rules, onSave, onClose }: { rules: string; onSave: (rules: string) => void; onClose: () => void }) {
  const [v, setV] = useState(rules)
  const add = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) file.text().then((t) => setV((x) => (x.trim() ? `${x.trimEnd()}\n\n${t}` : t).slice(0, MAX_RULES)))
  }
  return (
    <div className="chat-settings">
      <p className="dim">{tr('命名規約・必須の列・レビューの観点など、このプロジェクトの設計のルールを書いておくと、AIが毎回それに従って設計します。')}</p>
      <div className="field">
        <textarea
          rows={12}
          value={v}
          maxLength={MAX_RULES}
          aria-label={tr('設計のルール')}
          placeholder={tr('例: テーブル名は小文字のスネークケース。全テーブルに created_at と updated_at を付ける。論理名は日本語')}
          onChange={(e) => setV(e.target.value)}
        />
        <div className="row">
          <label className="btn">
            {tr('ファイルから追加(.md / .txt)')}
            <input type="file" accept=".md,.markdown,.txt,text/plain,text/markdown" hidden onChange={add} />
          </label>
          <small className="dim">
            {v.length} / {MAX_RULES}
          </small>
        </div>
      </div>
      <p className="dim">{tr('図の種類ごとに書き分けたいときは、「## ER図」「## クラス図」のように見出しを付けてください。')}</p>
      <div className="row">
        <button className="btn primary" onClick={() => (onSave(v), onClose())}>
          {tr('保存')}
        </button>
        <button className="btn" onClick={onClose}>
          {tr('閉じる')}
        </button>
      </div>
    </div>
  )
}

// The AI pane: a conversation about what to build; the AI draws the ER and class diagrams as it goes (one undo step for each answer).
export function ChatPane({
  project,
  activeId,
  live,
  commit,
  onOpen,
  server,
  onClose,
}: {
  project: Project
  server?: Server | null
  activeId: string | null
  live: (fn: (p: Project) => Project) => void
  commit: Commit
  onOpen: (id: string) => void
  onClose: () => void
}) {
  const [cfg, setCfg] = useState(getAi)
  useEffect(() => onAiChange(() => setCfg(getAi())), [])
  const [settings, setSettings] = useState(false)
  const [items, setItems] = useState<Item[]>([])
  // The chats this project keeps (newest first), the one shown (null: a new one, kept when the first message is sent), and the rules.
  const [chats, setChats] = useState<Chat[]>([])
  const [chatId, setChatId] = useState<string | null>(null)
  const [rulesOpen, setRulesOpen] = useState(false)
  const [draft, setDraft] = useState('')
  const [text, setText] = useState('')
  const [running, setRunning] = useState(false)
  const [err, setErr] = useState('')
  // Plugins the AI proposed in this conversation, by the id of the call.
  const [proposals, setProposals] = useState<Record<string, PluginPackage>>({})
  const abort = useRef<AbortController | null>(null)
  const latest = useRef(project)
  latest.current = project
  const bottom = useRef<HTMLDivElement>(null)
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: 'end' })
  }, [items, draft])
  useEffect(() => () => abort.current?.abort(), [])
  // The chats and rules come back when the pane opens: the latest chat goes on where it stopped.
  useEffect(() => {
    let live = true
    listChats(project.id).then((list) => {
      if (!live) return
      setChats(list)
      if (list[0]) (setChatId(list[0].id), setItems(list[0].items))
    })
    return () => {
      live = false
    }
  }, [project.id])
  const keep = (id: string, list: Item[]) => {
    const chat: Chat = { id, projectId: project.id, title: titleOf(list), items: list, updatedAt: Date.now() }
    saveChat(chat)
    setChats((c) => [chat, ...c.filter((x) => x.id !== id)])
  }
  const open = (id: string | null) => {
    setChatId(id)
    setItems(chats.find((c) => c.id === id)?.items ?? [])
    setProposals({})
    setErr('')
  }
  const remove = () => {
    if (!chatId) return
    deleteChat(chatId)
    const rest = chats.filter((c) => c.id !== chatId)
    setChats(rest)
    setChatId(rest[0]?.id ?? null)
    setItems(rest[0]?.items ?? [])
    setProposals({})
  }

  const ready = usable(cfg) && !settings

  const send = async (content: string) => {
    const message = content.trim()
    if (!message || running) return
    setText('')
    setErr('')
    setRunning(true)
    const history: Item[] = [...items, { kind: 'user', text: message }]
    const id = chatId ?? uid()
    setChatId(id)
    setItems(history)
    keep(id, history)
    const ctl = new AbortController()
    abort.current = ctl
    const before = latest.current
    let work = before
    try {
      await runAgent({
        endpoint: { provider: cfg.provider, key: keyOf(cfg), model: modelOf(cfg), ...(cfg.provider === 'custom' ? { baseUrl: urlOf(cfg) } : {}) },
        history,
        project: before,
        activeId,
        rules: rulesPrompt(project.rules),
        signal: ctl.signal,
        onItems: (i) => (setItems(i), setDraft(''), keep(id, i)),
        onProject: (p) => ((work = p), live(() => p)),
        onEvent: (e) => {
          if (e.type === 'round') setDraft('')
          else if (e.type === 'text') setDraft((d) => d + e.delta)
          else if (e.type === 'tool' && e.name === 'propose_plugin' && !e.isError) {
            try {
              const pkg = pluginFromProposal(e.input)
              setProposals((x) => ({ ...x, [e.id]: pkg }))
            } catch {
              /* it was checked when the tool ran */
            }
          }
        },
      })
    } catch (e) {
      if (!ctl.signal.aborted) setErr(errorText(e))
    } finally {
      // What was drawn is one step to undo.
      if (work !== before) {
        live(() => before)
        commit(() => work)
        // The diagrams the AI made are opened (the last one is shown).
        const had = new Set(before.diagrams.map((d) => d.id))
        for (const d of work.diagrams) if (!had.has(d.id)) onOpen(d.id)
      }
      setDraft('')
      setRunning(false)
      abort.current = null
    }
  }

  return (
    <aside className="code-pane chat-pane" aria-label={tr('AIと設計')}>
      <div className="code-head">
        <b>{tr('AIと設計')}</b>
        <span className="code-state">{ready ? PROVIDERS.find((p) => p.id === cfg.provider)!.label : ''}</span>
        <button className={`btn${project.rules?.trim() ? ' on' : ''}`} onClick={() => setRulesOpen((v) => !v)} disabled={running} title={tr('設計のルール')}>
          {tr('ルール')}
        </button>
        <button className="btn icon" aria-label={tr('設定')} title={tr('設定')} onClick={() => setSettings((v) => !v)} disabled={running}>
          ⚙
        </button>
        <button className="btn" aria-label={tr('閉じる')} onClick={onClose}>
          ×
        </button>
      </div>
      {usable(cfg) && !settings && !rulesOpen && (chats.length > 0 || items.length > 0) && (
        <div className="chat-bar">
          <select value={chatId ?? ''} disabled={running} aria-label={tr('会話')} onChange={(e) => open(e.target.value || null)}>
            {!chatId && <option value="">{tr('新しい会話')}</option>}
            {chats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
          {chatId && !running && (
            <button className="btn" onClick={() => open(null)} title={tr('この会話は残したまま、新しい会話を始める')}>
              {tr('新しい会話')}
            </button>
          )}
          {chatId && !running && (
            <button className="btn danger" onClick={remove} title={tr('この会話を削除する')}>
              {tr('削除')}
            </button>
          )}
        </div>
      )}
      {rulesOpen ? (
        <Rules rules={project.rules ?? ''} onSave={(rules) => commit((p) => (rules.trim() ? { ...p, rules } : (({ rules: _r, ...rest }) => rest)(p)))} onClose={() => setRulesOpen(false)} />
      ) : !usable(cfg) || settings ? (
        <Settings cfg={usable(cfg) || settings ? cfg : EMPTY} server={server} onDone={() => setSettings(false)} />
      ) : (
        <>
          <div className="chat-log">
            {items.length === 0 && !running && (
              <div className="chat-empty">
                <p>{tr('作りたいシステムを、ふだんの言葉で伝えてください。要件を一緒に整理しながら、図を描きます。')}</p>
                {SAMPLES().map((s) => (
                  <button key={s} className="btn" onClick={() => send(s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
            {items.map((it, i) =>
              it.kind === 'user' ? (
                <div key={i} className="chat-msg me">
                  {it.text}
                </div>
              ) : it.kind === 'assistant' ? (
                it.text ? (
                  <div key={i} className="chat-msg ai">
                    {it.text}
                  </div>
                ) : null
              ) : (
                <div key={i} className="chat-toolrow">
                  <div className={`chat-tool${it.isError ? ' bad' : ''}`} title={it.output}>
                    {it.isError ? '✗' : '✓'} {TOOL_LABEL[it.name]?.() ?? it.name}
                    {it.isError && <small> {it.output.slice(0, 120)}</small>}
                  </div>
                  {proposals[it.id] && <ProposalCard pkg={proposals[it.id]} />}
                </div>
              ),
            )}
            {draft && <div className="chat-msg ai">{draft}</div>}
            {running && !draft && <div className="chat-tool">…</div>}
            {err && <div className="err">{err}</div>}
            <div ref={bottom} />
          </div>
          <form
            className="chat-input"
            onSubmit={(e) => {
              e.preventDefault()
              send(text)
            }}
          >
            <textarea
              value={text}
              rows={2}
              placeholder={tr('要件や、変えたいことを入力(Enterで送信、Shift+Enterで改行)')}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  send(text)
                }
              }}
            />
            {running ? (
              <button className="btn danger" type="button" onClick={() => abort.current?.abort()}>
                {tr('止める')}
              </button>
            ) : (
              <button className="btn primary" type="submit" disabled={!text.trim()}>
                {tr('送信')}
              </button>
            )}
          </form>
        </>
      )}
    </aside>
  )
}
