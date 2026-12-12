import { useEffect, useRef, useState } from 'react'
import type { Commit } from '../diagrams/types'
import { tr } from '../i18n'
import { uid } from '../util'
import { Confirm } from '../ui'
import type { Project, TaskField } from '../types'
import { MAX_FIELDS, optionRenames, parseOptions, withFieldsEdited } from './model'

// The panel of the task fields (opened from the settings of the task list): the task fields of the project. Each is a name (バージョン, 工程...) and the values to choose from;
// a task is given one of them from a select box in its form, and each field is a column of the list. Renaming a value changes it in the tasks that have it.

const PRESETS: { name: () => string; options: () => string[] }[] = [
  { name: () => tr('バージョン'), options: () => [] },
  { name: () => tr('工程'), options: () => [tr('設計'), tr('製造'), tr('テスト')] },
]

export function FieldsPanel({ project, commit, x, y, onClose }: { project: Project; commit: Commit; x: number; y: number; onClose: () => void }) {
  const fields = project.taskFields ?? []
  // What is typed in each text box (the lines as they are, blank ones included, until the panel is closed).
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [onClose])

  const edit = (fn: (f: TaskField[]) => TaskField[], key: string, renames: { field: string; from: string; to: string }[] = []) => commit((p) => withFieldsEdited(p, fn, renames), key)
  const patch = (id: string, change: Partial<TaskField>) => (all: TaskField[]) => all.map((f) => (f.id === id ? { ...f, ...change } : f))
  const addField = (name: string, options: string[]) => commit((p) => withFieldsEdited(p, (all) => [...all, { id: uid(), name, options }]))
  const width = Math.min(460, window.innerWidth - 16)
  const left = Math.max(8, Math.min(x - 24, window.innerWidth - width - 8))
  const unused = PRESETS.filter((p) => !fields.some((f) => f.name === p.name()))

  return (
    <>
      <div className="menu-scrim" onPointerDown={onClose} />
      <div ref={ref} className="task-bubble task-settings" role="dialog" aria-label={tr('タスクの設定')} style={{ left, top: y + 10, width, maxHeight: `calc(100vh - ${y + 24}px)` }}>
        <b>{tr('タスクの区分')}</b>
        <p className="dim task-settings-note">{tr('バージョン、工程などの区分と、その選択肢を決めます。タスクの登録・編集の選択欄と、タスク一覧の列に出ます。')}</p>
        {fields.map((f) => (
          <section key={f.id} className="tf-field">
            <div className="row tf-head">
              <input value={f.name} aria-label={tr('区分の名前')} placeholder={tr('区分の名前(例: バージョン)')} onChange={(e) => edit(patch(f.id, { name: e.target.value }), `tf:${f.id}:name`)} />
              <Confirm label={tr('この区分を削除')} onYes={() => edit((all) => all.filter((x) => x.id !== f.id), `tf:${f.id}:del`)} />
            </div>
            <textarea
              className="tf-options"
              rows={Math.min(8, Math.max(3, f.options.length + 1))}
              value={drafts[f.id] ?? f.options.join('\n')}
              aria-label={tr('選択肢(1行に1つ)')}
              placeholder={tr('選択肢(1行に1つ。例: 設計 / 製造 / テスト を、改行で区切る)')}
              onChange={(e) => {
                const text = e.target.value
                setDrafts({ ...drafts, [f.id]: text })
                const next = parseOptions(text)
                if (next.join('\n') === f.options.join('\n')) return
                edit(
                  patch(f.id, { options: next }),
                  `tf:${f.id}:opts`,
                  optionRenames(f.options, next).map((r) => ({ field: f.id, ...r })),
                )
              }}
            />
            <label className="f tf-default">
              {tr('初期値(新しいタスクの選択値)')}
              <select value={f.default ?? ''} onChange={(e) => edit(patch(f.id, { default: e.target.value || undefined }), `tf:${f.id}:default`)}>
                <option value="">{tr('指定なし')}</option>
                {f.options.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </select>
            </label>
            <small className="dim">{tr('選択肢を消すと、その値のタスクは未指定に戻ります。名前を書き換えると、タスクの値も変わります。')}</small>
          </section>
        ))}
        {!fields.length && <p className="dim">{tr('区分はまだありません。')}</p>}
        {fields.length < MAX_FIELDS && (
          <div className="row tf-add">
            <button className="btn primary" onClick={() => addField(tr('新しい区分'), [])}>
              {tr('＋ 区分を追加')}
            </button>
            {unused.map((p) => (
              <button key={p.name()} className="btn" onClick={() => addField(p.name(), p.options())} title={p.options().join(' / ')}>
                {tr('＋ {name}', { name: p.name() })}
              </button>
            ))}
          </div>
        )}
      </div>
    </>
  )
}
