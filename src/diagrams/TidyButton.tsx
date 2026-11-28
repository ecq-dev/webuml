import { useState, type MutableRefObject } from 'react'
import { ToolIcon } from '../Tools'
import { tr } from '../i18n'
import type { TidyDir, TidyMenu, TidyOptions } from './tidy'
import type { BoardHandle } from './types'

// The header button that puts the boxes of the open diagram in order (the board answers on `apiRef`; undo goes back).
// When the board offers choices (`tidyMenu`), the button opens a small panel: the direction and the spacing. A choice lays the diagram out at once, so the
// person sees it and can try another; the last choice is kept for the kind (in this browser) and used the next time.

const DIRS: { dir: TidyDir; label: string; icon: string }[] = [
  { dir: 'LR', label: tr('左から右'), icon: 'M4 12h15 M14 7l5 5-5 5' },
  { dir: 'TB', label: tr('上から下'), icon: 'M12 4v15 M7 14l5 5 5-5' },
  { dir: 'RL', label: tr('右から左'), icon: 'M20 12H5 M10 7l-5 5 5 5' },
  { dir: 'BT', label: tr('下から上'), icon: 'M12 20V5 M7 10l5-5 5 5' },
]
const GAPS: { gap: number; label: string }[] = [
  { gap: 0.6, label: tr('狭い') },
  { gap: 1, label: tr('普通') },
  { gap: 1.6, label: tr('広い') },
]
const storeKey = (m: TidyMenu) => `webuml-tidy:${m.key}`
const load = (m: TidyMenu): TidyOptions => {
  try {
    const v = JSON.parse(localStorage.getItem(storeKey(m)) ?? 'null')
    if (v && typeof v === 'object') return v
  } catch {}
  return {}
}
const save = (m: TidyMenu, o: TidyOptions) => {
  try {
    localStorage.setItem(storeKey(m), JSON.stringify(o))
  } catch {}
}

export function TidyButton({ apiRef }: { apiRef: MutableRefObject<BoardHandle | null> }) {
  const [open, setOpen] = useState<{ x: number; y: number; menu: TidyMenu; o: TidyOptions } | null>(null)
  const run = (o: TidyOptions) => apiRef.current?.tidy?.(o)
  const choose = (patch: TidyOptions) => {
    if (!open) return
    const o = { ...open.o, ...patch }
    save(open.menu, o)
    setOpen({ ...open, o })
    run(o)
  }
  const menu = open?.menu
  const dir = open?.o.dir ?? menu?.dir
  const gap = open?.o.gap ?? 1
  const sides = open?.o.sides ?? 'both'
  const left = open ? Math.max(8, Math.min(open.x - 24, window.innerWidth - 300)) : 0
  return (
    <>
      <button
        className="tab-add icon kind-tool"
        onClick={(e) => {
          const m = apiRef.current?.tidyMenu
          if (!m) return apiRef.current?.tidy?.()
          if (open) return setOpen(null)
          const r = e.currentTarget.getBoundingClientRect()
          setOpen({ x: r.left + r.width / 2, y: r.bottom, menu: m, o: load(m) })
        }}
        aria-label={tr('図を整列')}
        aria-expanded={open ? true : undefined}
        title={tr('図を整列(つながりに沿って並べ直す。元に戻せます)')}
      >
        <ToolIcon path="M3 4h6v5H3z M15 4h6v5h-6z M9 15h6v5H9z M6 9v3h12V9 M12 12v3" />
      </button>
      {open && menu && (
        <>
          <div className="menu-scrim" onPointerDown={() => setOpen(null)} />
          <div
            className="bubble tool-bubble tidy-bubble"
            role="dialog"
            aria-label={tr('図を整列')}
            style={{ left, top: open.y + 10, ['--arrow' as string]: `${open.x - left}px` }}
            onKeyDown={(e) => e.key === 'Escape' && setOpen(null)}
          >
            <small>{tr('選ぶとすぐに並べ直します(元に戻せます)')}</small>
            {menu.dir && (
              <div className="tool-row">
                <span>{menu.dirs ? tr('並べる向き') : tr('つながりの向き')}</span>
                <div className="chips" role="radiogroup" aria-label={tr('つながりの向き')}>
                  {DIRS.filter((d) => !menu.dirs || menu.dirs.includes(d.dir)).map((d) => (
                    <button key={d.dir} role="radio" aria-checked={dir === d.dir} className={dir === d.dir ? 'on' : ''} title={d.label} aria-label={d.label} onClick={() => choose({ dir: d.dir })}>
                      <ToolIcon path={d.icon} />
                    </button>
                  ))}
                </div>
              </div>
            )}
            {menu.sides && (
              <div className="tool-row">
                <span>{tr('枝の向き')}</span>
                <div className="chips" role="radiogroup" aria-label={tr('枝の向き')}>
                  {(
                    [
                      ['both', tr('左右に')],
                      ['right', tr('右側だけ')],
                    ] as const
                  ).map(([k, l]) => (
                    <button key={k} role="radio" aria-checked={sides === k} className={sides === k ? 'on' : ''} onClick={() => choose({ sides: k })}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <div className="tool-row">
              <span>{tr('間隔')}</span>
              <div className="chips" role="radiogroup" aria-label={tr('間隔')}>
                {GAPS.map((g) => (
                  <button key={g.gap} role="radio" aria-checked={gap === g.gap} className={gap === g.gap ? 'on' : ''} onClick={() => choose({ gap: g.gap })}>
                    {g.label}
                  </button>
                ))}
              </div>
            </div>
            <button className="btn primary" autoFocus onClick={() => (run(open.o), setOpen(null))}>
              {tr('この設定で整列')}
            </button>
          </div>
        </>
      )}
    </>
  )
}
