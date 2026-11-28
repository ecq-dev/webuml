import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { lazyView } from '../diagrams/lazyBoard'
import type { Commit } from '../diagrams/types'
import { tr } from '../i18n'
import type { Diagram, Project } from '../types'
import { applyUcMarkdown, ucToMarkdown } from '../diagrams/usecase/definition'
import { docKindOf, templateOf } from './templates'
import { docName, withDoc } from './docs'

// The editor (with CodeMirror) is loaded when first opened.
const CodeEditor = lazyView(() => import('../ide/CodeEditor').then((m) => m.default))

const WIDTH_KEY = 'webuml-doc-width'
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
export function DocPane({ project, diagram, commit, id, onClose }: { project: Project; diagram: Diagram; commit: Commit; id: string; onClose: () => void }) {
  return <DocEditor project={project} diagram={diagram} commit={commit} id={id} onClose={onClose} />
}

function DocEditor({ project, diagram, commit, id, onClose }: { project: Project; diagram: Diagram; commit: Commit; id: string; onClose: () => void }) {
  const uc = project.useCases.find((u) => u.id === id)
  const template = uc ? '' : templateOf(docKindOf(project, diagram, id))
  const [initial] = useState(() => (uc ? ucToMarkdown(uc, project.actors, project.useCases) : diagram.docs?.[id] || template))
  const [text, setText] = useState(initial)
  const [width, setWidth] = useState(startWidth)
  const [unknown, setUnknown] = useState<string[]>([])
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
        <button className="btn doc-clear" aria-label={tr('削除')} title={tr('この内容を削除して、雛形に戻す(取り消しで元に戻せます)')} disabled={text.trim() === blank.trim()} onClick={clear}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13" />
          </svg>
        </button>
        <button className="btn" aria-label={tr('閉じる')} onClick={onClose}>
          ×
        </button>
      </div>
      <div className="code-body">
        <Suspense fallback={<p className="dim">{tr('読み込み中…')}</p>}>
          <CodeEditor value={text} onChange={setText} onBlur={() => save(text)} problems={[]} label={tr('詳細設計(Markdown)')} markdownMode />
        </Suspense>
      </div>
    </aside>
  )
}
