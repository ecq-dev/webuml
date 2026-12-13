import { toAiMarkdown } from './diagrams/aiMarkdown'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { TypeIcon } from './Tabs'
import { KIND_LIST, kindOf } from './diagrams'
import { referrers } from './diagrams/links'
import { fontCssFor, renderImage, type ImageFormat } from './exportImage'
import { projectHtml, type Shot } from './projectHtml'
import { toAiMarkdown as aiMarkdownOf } from './diagrams/aiMarkdown'
import { download, downloadBlob, PALETTE, uid } from './util'
import { Confirm } from './ui'
import { type Commit } from './diagrams/types'
import { FILE_EXT, type Diagram, type DisplayMode, type Project } from './types'
import { tr } from './i18n'

// `keep`: tapping outside does not close it (a form being filled in); Esc and × still do.
export function Modal({ title, onClose, wide, keep, children }: { title: string; onClose: () => void; wide?: boolean; keep?: boolean; children: ReactNode }) {
  // Closing by a tap outside needs the press and the release both there: a system gesture (switching apps on an iPad, a swipe from the edge) only starts a press and must not close it.
  const downOutside = useRef(false)
  useEffect(() => {
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div
      className="overlay"
      onPointerDown={(e) => (downOutside.current = e.target === e.currentTarget)}
      onPointerCancel={() => (downOutside.current = false)}
      onClick={(e) => {
        if (!keep && downOutside.current && e.target === e.currentTarget) onClose()
        downOutside.current = false
      }}
    >
      <div className={`modal${wide ? ' wide' : ''}`} role="dialog" aria-label={title}>
        <header className="panel-head">
          <b>{title}</b>
          <button className="btn icon" onClick={onClose} aria-label={tr('閉じる')}>
            ×
          </button>
        </header>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}

// The text formats that are code of a diagram language (the others are Markdown lists).
export const isCode = (f: { ext: string }) => f.ext === '.puml' || f.ext === '.mmd' || f.ext === '.sysml'

type Pick = 'project' | 'ai' | 'project-html' | ImageFormat | `text:${string}`

// One place for everything that leaves the app: the project file, an image / PDF of the open diagram (any kind of diagram),
// and the text formats of that diagram (PlantUML, Markdown…).
export function ExportDialog({
  project,
  diagram,
  display,
  codeOnly,
  captureAll,
  onClose,
}: {
  project: Project
  diagram: Diagram | null
  display: DisplayMode
  // Only the code (PlantUML, Mermaid, SysML v2) of the open diagram (the code icon of the header bar).
  codeOnly?: boolean
  // The pictures of all the diagrams (the project HTML); the screen shows each diagram in turn while it runs.
  captureAll?: (progress: (n: number, total: number) => void) => Promise<Map<string, Shot & { text: string }>>
  onClose: () => void
}) {
  const kind = diagram ? kindOf(diagram) : null
  const formats = kind ? (codeOnly ? kind.exports.filter(isCode) : kind.exports) : []
  const [pick, setPick] = useState<Pick>(codeOnly && formats[0] ? `text:${formats[0].id}` : 'project')
  const [mode, setMode] = useState<DisplayMode>(display)
  const [scale, setScale] = useState(2)
  const [transparent, setTransparent] = useState(false)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  const fmt = pick.startsWith('text:') ? formats.find((f) => f.id === pick.slice(5)) : undefined
  const text = useMemo(() => (pick === 'ai' ? toAiMarkdown(project, mode) : fmt && diagram ? fmt.generate(project, diagram, mode) : ''), [pick, fmt, project, diagram, mode])
  const baseName = (diagram?.name || 'diagram').replace(/[\\/:*?"<>|]/g, '_')
  const isImage = pick === 'png' || pick === 'svg' || pick === 'pdf' || pick === 'html'

  const choose = (p: Pick) => {
    setPick(p)
    setMsg('')
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setMsg(tr('コピーしました'))
    } catch {
      ref.current?.select()
      setMsg(tr('テキストを選択しました。コピーしてください'))
    }
  }
  const save = async () => {
    setMsg('')
    if (pick === 'project') return download(`${project.name || 'project'}${FILE_EXT}`, JSON.stringify(project, null, 2), 'application/json')
    if (pick === 'ai') return download(`${(project.name || 'project').replace(/[\\/:*?"<>|]/g, '_')}.md`, text, 'text/markdown')
    if (fmt) return download(`${baseName}${fmt.ext}`, text, 'text/plain')
    if (pick === 'project-html') {
      if (!captureAll) return
      setBusy(true)
      try {
        const shots = await captureAll((n, total) => setMsg(tr('図を読み込み中… {n} / {total}', { n, total })))
        setMsg(tr('ファイルを作っています…'))
        const words = [aiMarkdownOf(project, mode), project.name, ...[...shots.values()].map((s) => s.text)].join('\n')
        const html = projectHtml(project, shots, fontCssFor(words), mode, document.documentElement.lang || 'en')
        downloadBlob(`${(project.name || 'project').replace(/[\\/:*?"<>|]/g, '_')}.html`, new Blob([html], { type: 'text/html' }))
        setMsg('')
      } catch {
        setMsg(tr('HTMLを作れませんでした'))
      }
      setBusy(false)
      return
    }
    if (!isImage) return
    setBusy(true)
    try {
      downloadBlob(`${baseName}.${pick}`, await renderImage(pick, { transparent: transparent && pick !== 'pdf' && pick !== 'html', scale, title: diagram?.name }))
    } catch {
      setMsg(tr('画像を作れませんでした。図にテーブルなどを置いてから試してください'))
    }
    setBusy(false)
  }

  const Option = ({ id, label, note, disabled }: { id: Pick; label: string; note?: string; disabled?: boolean }) => (
    <button className={`btn exp-opt${pick === id ? ' on' : ''}`} aria-pressed={pick === id} disabled={disabled} onClick={() => choose(id)}>
      <b>{label}</b>
      {note && <span className="dim">{note}</span>}
    </button>
  )
  return (
    <Modal title={codeOnly ? tr('コード生成') : tr('書き出し')} onClose={onClose}>
      {!codeOnly && (
        <>
          <small>{tr('プロジェクト')}</small>
          <div className="exp-list">
            <Option id="project" label={tr('プロジェクトファイル')} note={FILE_EXT} />
            <Option id="ai" label={tr('AI向けMarkdown')} note=".md" />
            {captureAll && <Option id="project-html" label={tr('HTML(プロジェクト全体)')} note=".html" />}
          </div>
        </>
      )}
      <small>{diagram ? tr('開いている図: {name}', { name: diagram.name }) : tr('開いている図がありません')}</small>
      <div className="exp-list">
        {!codeOnly && (
          <>
            <Option id="png" label="PNG" note={tr('画像')} disabled={!diagram} />
            <Option id="svg" label="SVG" note={tr('画像')} disabled={!diagram} />
            <Option id="pdf" label="PDF" disabled={!diagram} />
            <Option id="html" label="HTML" note={tr('ブラウザで開く')} disabled={!diagram} />
          </>
        )}
        {formats.map((f) => (
          <Option key={f.id} id={`text:${f.id}`} label={f.label} note={f.ext} />
        ))}
      </div>
      {pick === 'project' && <p className="dim">{tr('すべての図とテーブルを1つのファイルに保存します。あとで開き直せます')}</p>}
      {pick === 'project-html' && (
        <p className="dim">
          {tr('すべての図を、画像・コード・一覧・Markdownの説明つきの1つのHTMLにまとめます。人はブラウザで読め、AIには同じ内容のMarkdown(ページ内の project-markdown)が渡せます。書き出し中は、画面に図が順に表示されます')}
        </p>
      )}
      {pick === 'ai' && <p className="dim">{tr('すべての図を、コード(Mermaid / PlantUML / SysML v2)と補足の一覧、メモにまとめた1つのMarkdownです。Claude CodeなどのAIに、設計として渡せます')}</p>}
      {isImage && (
        <>
          <p className="dim">{tr('図の全体を、いま画面に見えている配色のまま出力します')}</p>
          {pick === 'png' && (
            <label className="f">
              {tr('解像度')}
              <select value={scale} onChange={(e) => setScale(Number(e.target.value))}>
                <option value={1}>1x</option>
                <option value={2}>2x</option>
                <option value={3}>3x</option>
              </select>
            </label>
          )}
          {pick !== 'pdf' && pick !== 'html' && (
            <label className="chk">
              <input type="checkbox" checked={transparent} onChange={(e) => setTransparent(e.target.checked)} />
              {tr('背景を透明にする')}
            </label>
          )}
          {pick === 'html' && <p className="dim">{tr('図を1つのHTMLファイルにします。ブラウザで開くだけで見られ、拡大・縮小・スクロールができます(図は画像として埋め込みます)')}</p>}
          {pick === 'svg' && <p className="dim">{tr('SVGは、ブラウザで開く用途向けです(Illustratorなどでは表示が崩れることがあります)')}</p>}
        </>
      )}
      {(fmt || pick === 'ai' || pick === 'project-html') && (
        <>
          {(pick === 'ai' || pick === 'project-html' || fmt?.usesNameMode) && (
            <label className="f">
              {tr('名前の出力')}
              <select value={mode} onChange={(e) => setMode(e.target.value as DisplayMode)}>
                <option value="physical">{tr('物理名')}</option>
                <option value="logical">{tr('論理名')}</option>
                <option value="both">{tr('論理名 (物理名)')}</option>
              </select>
            </label>
          )}
          {pick !== 'project-html' && <textarea ref={ref} className="code" readOnly spellCheck={false} value={text} />}
        </>
      )}
      <div className="row">
        {(fmt || pick === 'ai') && (
          <button className="btn" onClick={copy}>
            {tr('コピー')}
          </button>
        )}
        <button className="btn primary" disabled={busy} onClick={save}>
          {busy
            ? tr('作成中…')
            : fmt
              ? tr('{ext}を保存', { ext: fmt.ext })
              : pick === 'ai'
                ? tr('{ext}を保存', { ext: '.md' })
                : pick === 'project'
                  ? tr('ダウンロード')
                  : tr('{ext}を保存', { ext: pick === 'project-html' ? '.html' : `.${pick}` })}
        </button>
        <span className="dim">{msg}</span>
      </div>
    </Modal>
  )
}

export function NameForm({ initial, label, onSubmit, onCancel }: { initial: string; label: string; onSubmit: (n: string) => void; onCancel: () => void }) {
  const [v, setV] = useState(initial)
  const go = () => v.trim() && onSubmit(v.trim())
  return (
    <div className="row">
      <input type="text" autoFocus value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} aria-label={tr('名前')} />
      <button className="btn" onClick={onCancel}>
        {tr('戻る')}
      </button>
      <button className="btn primary" onClick={go}>
        {label}
      </button>
    </div>
  )
}

const IC = {
  edit: 'M4 20h4L19 9l-4-4L4 16z M13 7l4 4',
  copy: 'M8 8h12v12H8z M16 8V4H4v12h4',
  del: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6',
}
const Ic = ({ path }: { path: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={path} />
  </svg>
)

export function DiagramsDialog({
  diagrams,
  activeId,
  onOpen,
  onCopy,
  onRename,
  onDelete,
  onClose,
}: {
  diagrams: Diagram[]
  activeId: string | null
  onOpen: (id: string) => void
  onCopy: (id: string) => void
  onRename: (id: string, name: string) => void
  onDelete: (id: string) => void
  onClose: () => void
}) {
  const [mode, setMode] = useState<{ kind: 'rename' | 'delete'; id: string } | null>(null)
  const [q, setQ] = useState('')
  const word = q.trim().toLowerCase()
  const hit = (d: Diagram) => !word || d.name.toLowerCase().includes(word)
  const first = KIND_LIST.flatMap((k) => diagrams.filter((d) => d.type === k.type && hit(d)))[0]
  return (
    <Modal title={tr('図の一覧')} onClose={onClose}>
      <input
        type="search"
        autoFocus
        aria-label={tr('図を絞り込み')}
        placeholder={tr('キーワードで絞り込み(Enterで先頭を開く)')}
        autoComplete="off"
        value={q}
        onChange={(ev) => setQ(ev.target.value)}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter' && !ev.nativeEvent.isComposing && first) {
            onOpen(first.id)
            onClose()
          }
        }}
      />
      <div className="plist scroll">
        {word && !first && <div className="dim">{tr('該当する図はありません')}</div>}
        {KIND_LIST.map((k) => {
          const list = diagrams.filter((d) => d.type === k.type && hit(d))
          if (!list.length) return null
          return (
            <section key={k.type} className="pcat">
              <h4>
                <TypeIcon type={k.type} />
                {k.label}
                <span className="dim"> {list.length}</span>
              </h4>
              {list.map((d) => (
                <div key={d.id} className={`prow${d.id === activeId ? ' cur' : ''}`}>
                  {mode?.kind === 'rename' && mode.id === d.id ? (
                    <NameForm
                      initial={d.name}
                      label={tr('変更')}
                      onSubmit={(n) => {
                        onRename(d.id, n)
                        setMode(null)
                      }}
                      onCancel={() => setMode(null)}
                    />
                  ) : (
                    <>
                      <button
                        className="info link"
                        onClick={() => {
                          onOpen(d.id)
                          onClose()
                        }}
                      >
                        <b>{d.name}</b>
                        <small className="mono">{kindOf(d).summarize(d)}</small>
                      </button>
                      {mode?.kind === 'delete' && mode.id === d.id ? (
                        <>
                          {referrers({ diagrams }, d.id).length > 0 && (
                            <small className="dim">
                              {tr('{names} から参照されています。削除すると参照は外れます', {
                                names: referrers({ diagrams }, d.id)
                                  .map((x) => x.name)
                                  .join('、'),
                              })}
                            </small>
                          )}
                          <button className="btn" onClick={() => setMode(null)}>
                            {tr('やめる')}
                          </button>
                          <button
                            className="btn danger"
                            onClick={() => {
                              onDelete(d.id)
                              setMode(null)
                            }}
                          >
                            {tr('削除する')}
                          </button>
                        </>
                      ) : (
                        <>
                          <button className="btn icon" onClick={() => setMode({ kind: 'rename', id: d.id })} aria-label={tr('名前変更')} title={tr('名前変更')}>
                            <Ic path={IC.edit} />
                          </button>
                          <button className="btn icon" onClick={() => onCopy(d.id)} aria-label={tr('コピー')} title={tr('コピー')}>
                            <Ic path={IC.copy} />
                          </button>
                          <button className="btn icon danger" disabled={diagrams.length <= 1} onClick={() => setMode({ kind: 'delete', id: d.id })} aria-label={tr('削除')} title={tr('削除')}>
                            <Ic path={IC.del} />
                          </button>
                        </>
                      )}
                    </>
                  )}
                </div>
              ))}
            </section>
          )
        })}
      </div>
      <div className="dim">{tr('図を削除してもテーブル(エンティティ)はプロジェクトに残ります')}</div>
    </Modal>
  )
}

export function CategoriesDialog({ project, commit, onClose }: { project: Project; commit: Commit; onClose: () => void }) {
  const edit = (id: string, patch: { name?: string; color?: string }, key?: string) =>
    commit((p) => ({ ...p, categories: p.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)) }), key && `cat:${id}:${key}`)
  return (
    <Modal title={tr('カテゴリの管理')} onClose={onClose}>
      <div className="row">
        <button
          className="btn primary"
          onClick={() =>
            commit((p) => ({
              ...p,
              categories: [...p.categories, { id: uid(), name: tr('カテゴリ{n}', { n: p.categories.length + 1 }), color: PALETTE[p.categories.length % PALETTE.length] }],
            }))
          }
        >
          {tr('カテゴリを追加')}
        </button>
      </div>
      {project.categories.length === 0 && <div className="dim">{tr('請求系・人事など、テーブルをまとめる分類を作れます')}</div>}
      <div className="plist">
        {project.categories.map((c) => (
          <div key={c.id} className="prow">
            <input type="text" value={c.name} aria-label={tr('カテゴリ名')} style={{ flex: '1 1 160px' }} onChange={(e) => edit(c.id, { name: e.target.value }, 'n')} />
            <div className="swatches">
              {PALETTE.map((col) => (
                <button key={col} className={`sw${c.color === col ? ' on' : ''}`} style={{ background: col }} onClick={() => edit(c.id, { color: col })} aria-label={tr('色 {col}', { col })} />
              ))}
            </div>
            <small className="dim">{tr('{n}件', { n: project.entities.filter((e) => e.categoryId === c.id).length })}</small>
            <Confirm
              label={tr('削除')}
              onYes={() =>
                commit((p) => ({
                  ...p,
                  categories: p.categories.filter((x) => x.id !== c.id),
                  entities: p.entities.map((e) => (e.categoryId === c.id ? { ...e, categoryId: null } : e)),
                }))
              }
            />
          </div>
        ))}
      </div>
    </Modal>
  )
}
