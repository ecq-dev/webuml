import { linkChoices } from '../diagrams/links'
import { tr } from '../i18n'
import type { DiagramType, Project } from '../types'

// Choosing another diagram of the project to point to, and going to it.
export function DiagramLinkField({
  project,
  label,
  types,
  except,
  value,
  onChange,
  onOpen,
}: {
  project: Project
  label: string
  types: DiagramType[]
  except?: string
  value?: string
  onChange: (id: string | undefined) => void
  onOpen: (id: string) => void
}) {
  return (
    <div className="row">
      <label className="f" style={{ flex: 1 }}>
        {label}
        <select value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
          <option value="">{tr('図を指定しない')}</option>
          {linkChoices(project, types, except).map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
      <button className="btn" disabled={!value} onClick={() => value && onOpen(value)}>
        {tr('開く')}
      </button>
    </div>
  )
}
