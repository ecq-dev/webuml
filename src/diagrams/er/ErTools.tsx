import type { ToolsSectionProps } from '../types'
import { tr } from '../../i18n'

// ER controls inside the tool bubble. (Table picker and name display live in the header bar.)
export function ErTools({ prefs, toggleCopyMode }: ToolsSectionProps) {
  return (
    <button className={`btn tool-toggle${prefs.copyMode ? ' on' : ''}`} aria-pressed={prefs.copyMode} onClick={toggleCopyMode} title={tr('オンにすると、図の名前や型をクリックしてコピーできます')}>
      {tr('名前コピー')}
    </button>
  )
}
