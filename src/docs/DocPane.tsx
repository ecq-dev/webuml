import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { lazyView } from '../diagrams/lazyBoard'
import type { Commit } from '../diagrams/types'
import { tr } from '../i18n'
import type { Diagram, Project } from '../types'
import { applyUcMarkdown, ucToMarkdown } from '../diagrams/usecase/definition'
import { docKindOf, templateOf } from './templates'
import { docName, withDoc } from './docs'
import { tsvToMarkdown } from './table'
import { MarkdownView } from './MarkdownView'
import type { EditorApi } from '../ide/CodeEditor'

// The editor (with CodeMirror) is loaded when first opened.
const CodeEditor = lazyView(() => import('../ide/CodeEditor').then((m) => m.default))

const WIDTH_KEY = 'webuml-doc-width'
const PREVIEW_KEY = 'webuml-doc-preview'
// The pane is made again for each object chosen. While it stays open, what it shows (the preview or the editor) is carried over to the next object;
// it is the stored choice only when the pane is opened, and the editor when it is opened to write (F3).
let editors = 0
let shownPreview = false
const MIN = 280
const clamp = (w: number) => Math.max(MIN, Math.min(w, Math.max(MIN, window.innerWidth - 240)))
const startWidth = () => {
  try {
    const w = Number(localStorage.getItem(WIDTH_KEY))
    if (w) return clamp(w)
  } catch {
    /* ignore */
  }
  return clamp(Math.min(480, window.innerWidth * 0.4))
}

// The detailed design of one object, as Markdown text, in a pane at the right (like the AI pane). Its width is set by dragging its left edge.
// An empty one starts from the outline of its kind (nothing is saved until something is written). A use case's definition is the same pane:
// its text is the use case's fields written out as sections (see usecase/definition.ts).
export function DocPane({ project, diagram, commit, id, onClose, edit }: { project: Project; diagram: Diagram; commit: Commit; id: string; onClose: () => void; edit?: boolean }) {
  return <DocEditor project={project} diagram={diagram} commit={commit} id={id} onClose={onClose} edit={edit} />
}

// `edit`: opened to write (the F3 key): the cursor goes into the editor, even when the preview was on.
function DocEditor({ project, diagram, commit, id, onClose, edit }: { project: Project; diagram: Diagram; commit: Commit; id: string; onClose: () => void; edit?: boolean }) {
  const uc = project.useCases.find((u) => u.id === id)
  const template = uc ? '' : templateOf(docKindOf(project, diagram, id))
  const [initial] = useState(() => (uc ? ucToMarkdown(uc, project.actors, project.useCases) : diagram.docs?.[id] || template))
  const [text, setText] = useState(initial)
  const [width, setWidth] = useState(startWidth)
  const [unknown, setUnknown] = useState<string[]>([])
  // The table panel (rows pasted from a spreadsheet) and the editor, to put the table on the line the cursor is on.
  const [tableOpen, setTableOpen] = useState(false)
  // The preview shows the text as it will read, instead of the editor; the choice is kept for the next time.
  const [preview, setPreview] = useState(() => {
    // Another object was chosen while the pane stayed open: keep showing what was shown.
    if (editors > 0) return shownPreview
    if (edit) return false
    try {
      return localStorage.getItem(PREVIEW_KEY) === '1'
    } catch {
      return false
    }
  })
  shownPreview = preview
  useEffect(() => {
    editors++
    return () => {
      editors--
    }
  }, [])
  const togglePreview = () => {
    setTableOpen(false)
    setPreview((v) => {
      try {
        localStorage.setItem(PREVIEW_KEY, v ? '0' : '1')
      } catch {
        /* ignore */
      }
      return !v
    })
  }
  const [rows, setRows] = useState('')
  const editor = useRef<EditorApi | null>(null)
  const table = tsvToMarkdown(rows)
  const insertTable = () => {
    if (!table) return
    editor.current?.insertBlock(table)
    setRows('')
    setTableOpen(false)
  }
  // What was last saved: the text is saved when it differs from this.
  const saved = useRef(initial)
  const latest = useRef({ text, project })
  latest.current = { text, project }
  const save = useCallback(
    (md: string) => {
      if (md === saved.current) return
      saved.current = md
      if (uc) {
        const r = applyUcMarkdown(md, latest.current.project.actors, latest.current.project.useCases, id)
        setUnknown(r.unknown)
        commit((p) => ({ ...p, useCases: p.useCases.map((u) => (u.id === id ? { ...u, ...r.patch } : u)) }), `uc:${id}:doc`)
        return
      }
      // Nothing written (or the outline left as it was) keeps nothing.
      const keep = md.trim() === template.trim() ? '' : md
      commit((p) => ({ ...p, diagrams: p.diagrams.map((d) => (d.id === diagram.id ? withDoc(d, id, keep) : d)) }), `doc:${id}`)
    },
    [commit, diagram.id, id, uc, template],
  )
  // Saves a moment after typing stops, and when the pane is closed or another object is chosen.
  useEffect(() => {
    const t = setTimeout(() => save(text), 600)
    return () => clearTimeout(t)
  }, [text, save])
  useEffect(
    () => () => {
      save(latest.current.text)
    },
    [save],
  )

  const drag = (ev: React.PointerEvent<HTMLDivElement>) => {
    ev.preventDefault()
    const x0 = ev.clientX
    const w0 = width
    let w = w0
    const move = (e: PointerEvent) => setWidth((w = clamp(w0 + x0 - e.clientX)))
    const up = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      try {
        localStorage.setItem(WIDTH_KEY, String(Math.round(w)))
      } catch {
        /* ignore */
      }
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  // The text with nothing written: the outline of its kind (a use case: all its items empty). Deleting goes back to it.
  const blank = uc
    ? ucToMarkdown(
        {
          ...uc,
          summary: '',
          primaryActorId: null,
          secondaryActorIds: [],
          preconditions: '',
          postconditions: '',
          basicFlow: '',
          alternativeFlows: '',
          exceptionFlows: '',
          relatedIds: [],
          remarks: '',
        },
        project.actors,
        project.useCases,
      )
    : template
  const clear = () => {
    setText(blank)
    save(blank)
  }
  const name = uc ? `${uc.code} ${uc.name}`.trim() : docName(project, diagram, id)
  return (
    <aside className="code-pane doc-pane" aria-label={tr('詳細設計')} style={{ flexBasis: width }}>
      <div className="doc-grip" role="separator" aria-orientation="vertical" aria-label={tr('幅を変える')} title={tr('ドラッグで幅を変える')} onPointerDown={drag} />
      <div className="code-head">
        <b>{`${uc ? tr('ユースケース定義') : tr('詳細設計')}${name ? `: ${name}` : ''}`}</b>
        <span className={`code-state${unknown.length ? ' bad' : ''}`} role="status">
          {unknown.length ? tr('図にない名前は反映されません: {names}', { names: unknown.join('、') }) : tr('Markdownで書けます。自動で保存されます')}
        </span>
        <button
          className={`btn doc-tool${preview ? ' on' : ''}`}
          aria-label={tr('プレビュー')}
          aria-pressed={preview}
          title={tr('書いた内容を、仕上がりの形で見る(もう一度で、編集に戻る)')}
          onClick={togglePreview}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </button>
        <button
          className={`btn doc-tool${tableOpen ? ' on' : ''}`}
          disabled={preview}
          aria-label={tr('表を挿入')}
          aria-expanded={tableOpen}
          title={tr('表を挿入(Excelなどからコピーした行を貼り付けて、Markdownの表にする)')}
          onClick={() => setTableOpen((v) => !v)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 5h18v14H3z M3 10h18 M3 15h18 M9 5v14 M15 5v14" />
          </svg>
        </button>
        <button className="btn doc-clear" aria-label={tr('削除')} title={tr('この内容を削除して、雛形に戻す(取り消しで元に戻せます)')} disabled={text.trim() === blank.trim()} onClick={clear}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13" />
          </svg>
        </button>
        <button className="btn" aria-label={tr('閉じる')} onClick={onClose}>
          ×
        </button>
      </div>
      {tableOpen && !preview && (
        <div className="doc-table" role="dialog" aria-label={tr('表を挿入')}>
          <p className="dim">{tr('Excelなどでセルをコピーして、ここに貼り付けてください。1行目が見出しになります。')}</p>
          <textarea
            autoFocus
            value={rows}
            onChange={(e) => setRows(e.target.value)}
            placeholder={tr('ここに貼り付け(タブ区切りの複数行)')}
            aria-label={tr('表にする行')}
            spellCheck={false}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setTableOpen(false)
              else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) insertTable()
            }}
          />
          {table && <pre className="doc-table-preview">{table}</pre>}
          <div className="row">
            <button className="btn" onClick={() => setTableOpen(false)}>
              {tr('やめる')}
            </button>
            <button className="btn primary" disabled={!table} onClick={insertTable}>
              {tr('挿入')}
            </button>
          </div>
        </div>
      )}
      <div className="code-body">
        {preview ? (
          <div className="doc-preview">{text.trim() ? <MarkdownView source={text} /> : <p className="dim">{tr('まだ何も書かれていません')}</p>}</div>
        ) : (
          <Suspense fallback={<p className="dim">{tr('読み込み中…')}</p>}>
            <CodeEditor value={text} onChange={setText} onBlur={() => save(text)} problems={[]} label={tr('詳細設計(Markdown)')} markdownMode apiRef={editor} autoFocus={edit} />
          </Suspense>
        )}
      </div>
    </aside>
  )
}
