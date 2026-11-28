import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BoardFrame } from '../board/BoardFrame'
import { lazyView } from '../diagrams/lazyBoard'
import type { CodeProblem, Commit, DiagramKind } from '../diagrams/types'
import { tr } from '../i18n'
import type { Diagram, Project } from '../types'

const CodeEditor = lazyView(() => import('./CodeEditor').then((m) => m.default))

// The code pane: the text of the open diagram beside it. A change to the diagram rewrites the text; a change to the text (once it reads without errors) changes the diagram.
export function CodePane({ project, diagram, kind, commit, onClose }: { project: Project; diagram: Diagram; kind: DiagramKind; commit: Commit; onClose: () => void }) {
  const code = kind.code!
  const format = kind.exports.find((e) => e.id === code.exportId)!
  const generated = useMemo(() => format.generate(project, diagram, 'both'), [format, project, diagram])
  // The text being edited, while it is not the text of the diagram (typed, or with errors that keep it from the diagram).
  const [draft, setDraft] = useState<string | null>(null)
  const [problems, setProblems] = useState<CodeProblem[]>([])
  const [copied, setCopied] = useState(false)
  const latest = useRef(diagram)
  latest.current = diagram
  // The diagram the pane itself made: a change to any other means the diagram was edited, and the text starts over from it.
  const mine = useRef<unknown>(null)
  const timer = useRef(0)

  useEffect(() => {
    if (diagram !== mine.current) {
      setDraft(null)
      setProblems([])
    }
  }, [diagram])
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const edit = useCallback(
    (text: string) => {
      setDraft(text)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => {
        const r = code.apply(latest.current, text)
        setProblems(r.problems)
        if (r.problems.some((p) => p.severity === 'error') || !r.changed) return
        mine.current = r.diagram
        commit((p) => ({ ...p, diagrams: p.diagrams.map((d) => (d.id === r.diagram.id ? r.diagram : d)) }), `code:${r.diagram.id}`)
      }, 500)
    },
    [code, commit],
  )

  const errors = problems.filter((p) => p.severity === 'error').length
  const warnings = problems.length - errors
  const text = draft ?? generated
  return (
    <aside className="code-pane" aria-label={tr('コード編集')}>
      <div className="code-head">
        <b>{format.label}</b>
        <span className={`code-state${errors ? ' bad' : ''}`} role="status">
          {errors ? tr('エラー {n} 件: 図には反映されていません', { n: errors }) : warnings ? tr('警告 {n} 件', { n: warnings }) : tr('図と同期しています')}
        </span>
        <button
          className="btn"
          onClick={() => {
            navigator.clipboard?.writeText(text).then(
              () => {
                setCopied(true)
                window.setTimeout(() => setCopied(false), 1500)
              },
              () => {},
            )
          }}
        >
          {copied ? tr('コピーしました') : tr('コピー')}
        </button>
        <button className="btn" aria-label={tr('閉じる')} onClick={onClose}>
          ×
        </button>
      </div>
      <div className="code-body">
        <BoardFrame>
          <CodeEditor
            value={text}
            onChange={edit}
            // A text that reads without errors goes back to the diagram's own wording when the editor is left; one with errors stays for the writer to mend.
            onBlur={() => {
              window.clearTimeout(timer.current)
              if (draft === null) return
              const r = code.apply(latest.current, draft)
              if (r.problems.some((p) => p.severity === 'error')) return setProblems(r.problems)
              if (r.changed) {
                mine.current = r.diagram
                commit((p) => ({ ...p, diagrams: p.diagrams.map((d) => (d.id === r.diagram.id ? r.diagram : d)) }), `code:${r.diagram.id}`)
              }
              setProblems(r.problems)
              // Warnings keep the text as written (what the diagram cannot take would be lost).
              if (!r.problems.length) setDraft(null)
            }}
            problems={problems}
            label={tr('コード編集')}
          />
        </BoardFrame>
      </div>
    </aside>
  )
}
