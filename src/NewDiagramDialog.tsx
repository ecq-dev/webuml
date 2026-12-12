import { useState } from 'react'
import { Modal } from './Dialogs'
import { KIND_FAMILIES } from './diagrams'
import { tr } from './i18n'
import { TypeIcon } from './Tabs'
import type { DiagramType } from './types'

// Choosing the kind of a new diagram: the families (UML, ...) as tabs, starting with the family of the open diagram.
export function NewDiagramDialog({ current, first, onNew, onClose }: { current?: DiagramType; first?: boolean; onNew: (type: DiagramType) => void; onClose: () => void }) {
  const [family, setFamily] = useState(() => KIND_FAMILIES.find((f) => f.groups.some((g) => g.kinds.some((k) => k.type === current)))?.id ?? 'uml')
  const shown = KIND_FAMILIES.find((f) => f.id === family) ?? KIND_FAMILIES.find((f) => f.id === 'uml') ?? KIND_FAMILIES[0]
  return (
    <Modal title={first ? tr('最初に描く図の種類') : tr('新規作成する図の種類')} wide onClose={onClose}>
      {first && <p className="dim">{tr('対応している図の一覧です。選ぶと、その図で始まります(図はあとからいくつでも追加できます。選ばずに閉じると、ER図で始まります)')}</p>}
      <div className="seg kind-families" role="tablist" aria-label={tr('図のグループ')}>
        {KIND_FAMILIES.map((f) => (
          <button key={f.id} className={`btn${f.id === family ? ' on' : ''}`} role="tab" aria-selected={f.id === family} onClick={() => setFamily(f.id)}>
            {f.label}
          </button>
        ))}
      </div>
      <div className="kind-groups" role="tabpanel" aria-label={shown.label}>
        {shown.groups.map((g) => (
          <section key={g.id} aria-label={g.label || shown.label}>
            {g.label && <h5>{g.label}</h5>}
            <div className="kind-grid">
              {g.kinds.map((k) => (
                <button
                  key={k.type}
                  className="kind-card"
                  onClick={() => {
                    onClose()
                    onNew(k.type)
                  }}
                >
                  <b>
                    <TypeIcon type={k.type} />
                    {k.label}
                  </b>
                  <span>{k.description}</span>
                  {g.shared?.includes(k.type) && <small>{tr('UMLと共通')}</small>}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </Modal>
  )
}
