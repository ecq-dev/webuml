import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { bracketMatching, indentOnInput } from '@codemirror/language'
import { lintGutter, setDiagnostics, type Diagnostic } from '@codemirror/lint'
import { Annotation, EditorState } from '@codemirror/state'
import { EditorView, drawSelection, highlightActiveLine, keymap, lineNumbers } from '@codemirror/view'
import { useEffect, useRef } from 'react'
import type { CodeProblem } from '../diagrams/types'
import { markdown } from '@codemirror/lang-markdown'
import { sysmlLanguage } from './sysmlLanguage'

// The code editor of the code pane (loaded when it is first opened). A text set from outside does not count as an edit.
const outside = Annotation.define<boolean>()

const theme = EditorView.theme({
  '&': { height: '100%', color: 'var(--ink)', backgroundColor: 'var(--surface)', fontSize: '13px' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.6' },
  '.cm-gutters': { backgroundColor: 'var(--chrome)', color: 'var(--dim)', border: 'none' },
  '.cm-activeLine': { backgroundColor: 'transparent' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--ink)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-cursor': { borderLeftColor: 'var(--ink)' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: 'color-mix(in srgb, var(--accent) 30%, transparent)' },
})

export interface CodeEditorProps {
  value: string
  onChange: (text: string) => void
  onBlur: () => void
  problems: CodeProblem[]
  label: string
  // Edit Markdown instead of SysML v2 (no lines to mark).
  markdownMode?: boolean
}

export default function CodeEditor({ value, onChange, onBlur, problems, label, markdownMode }: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | null>(null)
  const handlers = useRef({ onChange, onBlur })
  handlers.current = { onChange, onBlur }

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          history(),
          drawSelection(),
          highlightActiveLine(),
          indentOnInput(),
          bracketMatching(),
          lintGutter(),
          keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
          markdownMode ? [markdown(), EditorView.lineWrapping] : sysmlLanguage,
          theme,
          EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !u.transactions.some((t) => t.annotation(outside))) handlers.current.onChange(u.state.doc.toString())
          }),
          EditorView.domEventHandlers({ blur: () => void handlers.current.onBlur() }),
        ],
      }),
    })
    view.current = v
    return () => {
      v.destroy()
      view.current = null
    }
    // The editor is made once; later values come in below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const v = view.current
    if (v && v.state.doc.toString() !== value) v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value }, annotations: outside.of(true) })
  }, [value])

  useEffect(() => {
    const v = view.current
    if (!v) return
    const len = v.state.doc.length
    const marks: Diagnostic[] = problems.map((p) => ({ from: Math.min(p.from, len), to: Math.min(Math.max(p.to, p.from + 1), len), severity: p.severity, message: p.message }))
    v.dispatch(setDiagnostics(v.state, marks))
  }, [problems, value])

  return <div className="code-editor" ref={host} />
}
