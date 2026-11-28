import { useState } from 'react'
import { Modal } from '../Dialogs'
import { parseProject } from '../project'
import type { Diagram, Project } from '../types'
import { buildInput } from './convert'
import type { ActionRef } from './PluginProvider'
import type { PluginInput } from './types'
import { tr } from '../i18n'

const KEY = 'webuml-plugin-options'
const readSaved = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}')
  } catch {
    return {}
  }
}

// Asks for what an action declares before it runs: choices (`options`) and, for `file`, the file.
// A `.webuml` file (`file.as: 'project'`) is read here and passed on as `before`, in the same shape as the current project.
export function ActionDialog({ project, diagram, reference, onRun, onClose }: { project: Project; diagram?: Diagram; reference: ActionRef; onRun: (input: PluginInput) => void; onClose: () => void }) {
  const { action, plugin } = reference
  const saveKey = `${plugin.pkg.id}:${action.id}`
  const [values, setValues] = useState<Record<string, string>>(() => {
    const saved = readSaved()
    return Object.fromEntries((action.options ?? []).map((o) => [o.id, o.choices.some((c) => c.value === saved[`${saveKey}:${o.id}`]) ? saved[`${saveKey}:${o.id}`] : o.choices[0].value]))
  })
  const [file, setFile] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const go = async () => {
    setError('')
    setBusy(true)
    try {
      const input: PluginInput = { ...buildInput(project, diagram ?? null, action), ...(action.options ? { options: values } : {}) }
      if (action.file && file) {
        if (action.file.as === 'project') {
          let before: Project
          try {
            before = parseProject(await file.text())
          } catch {
            throw new Error(tr('.webuml ファイルとして読めませんでした'))
          }
          const b = buildInput(before, null, action)
          input.before = { project: b.project, entities: b.entities, sequences: b.sequences }
        } else input.file = file
      }
      try {
        const saved = readSaved()
        for (const [k, v] of Object.entries(values)) saved[`${saveKey}:${k}`] = v
        localStorage.setItem(KEY, JSON.stringify(saved))
      } catch {
        /* remembering the choices is optional */
      }
      onRun(input)
      onClose()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(false)
    }
  }

  return (
    <Modal title={tr(action.label)} onClose={onClose}>
      {plugin.pkg.description && <p className="dim">{tr(plugin.pkg.description)}</p>}
      {action.file && (
        <label className="field">
          <span>{action.file.as === 'project' ? tr('改修前のファイル(.webuml)') : tr('ファイル')}</span>
          <input type="file" accept={action.file.accept} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        </label>
      )}
      {(action.options ?? []).map((o) => (
        <label className="field" key={o.id}>
          <span>{tr(o.label)}</span>
          <select value={values[o.id]} onChange={(e) => setValues((v) => ({ ...v, [o.id]: e.target.value }))}>
            {o.choices.map((c) => (
              <option key={c.value} value={c.value}>
                {tr(c.label)}
              </option>
            ))}
          </select>
        </label>
      ))}
      {error && <p className="plugin-error">{error}</p>}
      <div className="row">
        <button className="btn" onClick={onClose}>
          {tr('やめる')}
        </button>
        <span className="sp" />
        <button className="btn primary" disabled={busy || (!!action.file && !file)} onClick={go}>
          {tr('実行')}
        </button>
      </div>
    </Modal>
  )
}
