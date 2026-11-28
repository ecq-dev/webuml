import { ToolIcon } from '../../Tools'
import type { HeaderToolsProps } from '../types'
import { tr } from '../../i18n'
import { TidyButton } from '../TidyButton'

// Header bar controls that go with an open ER diagram: name display.
const PLUGIN_ICON = 'M10 4a2 2 0 114 0v2h4v4h2a2 2 0 110 4h-2v4h-4v-2a2 2 0 10-4 0v2H6v-4H4a2 2 0 110-4h2V6h4z'

export function ErHeader({ prefs, plugins, setDisplay, setShowNotNull, apiRef }: HeaderToolsProps) {
  return (
    <>
      <TidyButton apiRef={apiRef} />
      {plugins.map((p) => (
        <button key={p.key} className="tab-add icon kind-tool" onClick={p.onClick} aria-label={p.label} title={p.label}>
          <ToolIcon path={p.icon ?? PLUGIN_ICON} />
        </button>
      ))}
      <div className="seg head-seg" role="group" aria-label={tr('名前の表示')}>
        {(
          [
            ['logical', tr('論理')],
            ['physical', tr('物理')],
            ['both', tr('両方')],
          ] as const
        ).map(([k, l]) => (
          <button key={k} className={`btn${prefs.display === k ? ' on' : ''}`} aria-pressed={prefs.display === k} onClick={() => setDisplay(k)}>
            {l}
          </button>
        ))}
      </div>
      <div className="seg head-seg" role="group" aria-label={tr('NOT NULL表示')}>
        <button className={`btn${prefs.showNotNull ? ' on' : ''}`} aria-pressed={prefs.showNotNull} title={tr('NOT NULL列を表示')} onClick={() => setShowNotNull(!prefs.showNotNull)}>
          NOT NULL
        </button>
      </div>
    </>
  )
}
