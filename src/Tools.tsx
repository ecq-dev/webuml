import type { ReactNode } from 'react'
import { getLangSetting, LANGS, setLangSetting, tr } from './i18n'
import { getThemeSetting, setThemeSetting, type ThemeSetting } from './theme'

const ICON = {
  tools: 'M4 7h16 M4 12h16 M4 17h16',
  select: 'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5 M9 9h6v6H9z',
  new: 'M5 3h9l5 5v13H5z M12 11v6 M9 14h6',
  open: 'M3 6h6l2 2h10v11H3z',
  undo: 'M9 6L4 11l5 5 M4 11h10a6 6 0 010 8h-3',
  redo: 'M15 6l5 5-5 5 M20 11H10a6 6 0 000 8h3',
  out: 'M12 3v12 M7 10l5 5 5-5 M4 20h16',
  gear: 'M12 9a3 3 0 100 6 3 3 0 000-6z M19 12l2-1.2-1.6-2.8-2.3.6a7 7 0 00-1.6-.9L15 5h-3.2l-.5 2.7a7 7 0 00-1.6.9l-2.3-.6L5.8 10.8 7.8 12a7 7 0 000 1.8l-2 1.2 1.6 2.8 2.3-.6c.5.4 1 .7 1.6.9l.5 2.7H15l.5-2.7c.6-.2 1.1-.5 1.6-.9l2.3.6 1.6-2.8-2-1.2c.1-.6.1-1.2 0-1.8z',
  auto: 'M12 4a8 8 0 100 16V4z M12 4a8 8 0 010 16',
  sun: 'M12 8a4 4 0 100 8 4 4 0 000-8z M12 2v2 M12 20v2 M2 12h2 M20 12h2 M5 5l1.4 1.4 M17.6 17.6L19 19 M5 19l1.4-1.4 M17.6 6.4L19 5',
  moon: 'M20 14.5A8 8 0 019.5 4 8 8 0 1020 14.5z',
}
const THEMES: { id: ThemeSetting; label: () => string; icon: string }[] = [
  { id: 'auto', label: () => 'Auto', icon: ICON.auto },
  { id: 'light', label: () => tr('ライト'), icon: ICON.sun },
  { id: 'dark', label: () => tr('ダーク'), icon: ICON.moon },
]

// A magnifier, for the tools that search (the ER table list, the mind map finder).
export const FIND_ICON = 'M10.5 4a6.5 6.5 0 104.1 11.6l4.7 4.7 1.4-1.4-4.7-4.7A6.5 6.5 0 0010.5 4z'

export const ToolIcon = ({ path }: { path: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={path} />
  </svg>
)

// Switches between the normal operation and the select mode (drag draws a box, a tap adds one box to the selection): for touch and pen.
export function SelectModeButton({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      className={`tab-add icon${on ? ' on' : ''}`}
      aria-label={tr('選択モード')}
      aria-pressed={on}
      title={tr('オンにすると、ドラッグで四角い枠の範囲選択、タップで1つずつ複数選択になります(キーボードのShiftと同じ)。画面の移動は2本指で行います')}
      onClick={onToggle}
    >
      <ToolIcon path={ICON.select} />
    </button>
  )
}

// Always-visible button that opens the tool bubble.
export function ToolsButton({ open, onToggle }: { open: boolean; onToggle: (x: number, y: number) => void }) {
  return (
    <button
      className={`tab-add tools-btn${open ? ' on' : ''}`}
      aria-label={tr('ツール')}
      aria-haspopup="dialog"
      aria-expanded={open}
      title={tr('ツール')}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        onToggle(r.left + r.width / 2, r.bottom)
      }}
    >
      <ToolIcon path={ICON.tools} />
    </button>
  )
}

export function ToolBubble({
  x,
  y,
  projectName,
  onClose,
  children,
}: {
  x: number
  y: number
  projectName: string
  // Plugin actions that apply to the open diagram / the whole project.
  onClose: () => void
  children?: ReactNode
}) {
  const left = Math.max(8, Math.min(x - 24, window.innerWidth - 348))
  return (
    <>
      <div className="menu-scrim" onPointerDown={onClose} />
      <div
        className="bubble tool-bubble"
        role="dialog"
        aria-label={tr('ツール')}
        style={{ left, top: y + 10, ['--arrow' as string]: `${x - left}px` }}
        onKeyDown={(e) => e.key === 'Escape' && onClose()}
      >
        <small>
          {tr('プロジェクト')}: {projectName || '-'}
        </small>
        {children}
        <section className="tool-set" aria-label={tr('設定')}>
          <h4>
            <ToolIcon path={ICON.gear} />
            {tr('設定')}
          </h4>
          <div className="tool-row">
            <span>{tr('言語')}</span>
            <div className="chips" role="radiogroup" aria-label={tr('言語')}>
              {LANGS.map((l) => (
                <button
                  key={l.id}
                  role="radio"
                  aria-checked={getLangSetting() === l.id}
                  className={getLangSetting() === l.id ? 'on' : ''}
                  title={l.id === 'auto' ? tr('自動(システムの言語)') : undefined}
                  onClick={() => {
                    if (getLangSetting() === l.id) return
                    setLangSetting(l.id)
                    window.location.reload()
                  }}
                >
                  {l.label}
                </button>
              ))}
            </div>
          </div>
          <div className="tool-row">
            <span>{tr('配色')}</span>
            <div className="chips" role="radiogroup" aria-label={tr('配色')}>
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  role="radio"
                  aria-checked={getThemeSetting() === t.id}
                  className={getThemeSetting() === t.id ? 'on' : ''}
                  title={t.id === 'auto' ? tr('自動(システムの設定)') : undefined}
                  onClick={() => {
                    if (getThemeSetting() === t.id) return
                    setThemeSetting(t.id)
                    window.location.reload()
                  }}
                >
                  <ToolIcon path={t.icon} />
                  {t.label()}
                </button>
              ))}
            </div>
          </div>
        </section>
        <small className="tool-version">WebUML v{__APP_VERSION__}</small>
      </div>
    </>
  )
}
