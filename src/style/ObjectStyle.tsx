import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { forText } from '../board/keys'
import { tr } from '../i18n'
import type { Diagram, ObjStyle } from '../types'
import { PALETTE } from '../util'
import type { Commit } from '../diagrams/types'
import { isColor, paint, styleSheet } from './styles'

// Colours of objects, for every kind of diagram: the provider holds the diagram's styles and writes the stylesheet,
// and the colour icon of a chosen object's icon bar (see IconBar) opens the ColorPanel.

type Ctx = { styles: Record<string, ObjStyle>; set: (ids: string[], part: 'fill' | 'stroke', color: string | undefined) => void }
const Style = createContext<Ctx>({ styles: {}, set: () => {} })

export function ObjectStyleProvider({ diagram, commit, children }: { diagram: Diagram; commit: Commit; children: ReactNode }) {
  const styles = diagram.styles
  const ctx = useMemo<Ctx>(
    () => ({
      styles: styles ?? {},
      set: (ids, part, color) => commit((p) => ({ ...p, diagrams: p.diagrams.map((d) => (d.id === diagram.id ? withStyles(d, paint(d.styles, ids, part, color)) : d)) })),
    }),
    [styles, commit, diagram.id],
  )
  return (
    <Style.Provider value={ctx}>
      <style data-object-styles>{styleSheet(styles)}</style>
      {children}
    </Style.Provider>
  )
}

const withStyles = (d: Diagram, styles: Record<string, ObjStyle>): Diagram => {
  const { styles: _old, ...rest } = d
  return (Object.keys(styles).length ? { ...rest, styles } : rest) as Diagram
}

export const useObjectStyles = () => useContext(Style)

// Whether the colour icon has anything to offer a line: only its colour, not a background.
export function ColorPanel({ ids, line, fillOnly }: { ids: string[]; line?: boolean; fillOnly?: boolean }) {
  const { styles, set } = useObjectStyles()
  const [part, setPart] = useState<'fill' | 'stroke'>(line ? 'stroke' : 'fill')
  const current = ids.length ? styles[ids[0]]?.[part] : undefined
  const pick = (color: string | undefined) => set(ids, part, color)
  // Number keys choose a colour: 0 takes the colour away, 1 to 9 are the first nine of the palette.
  const latest = useRef(pick)
  latest.current = pick
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing || e.key.length !== 1 || !/[0-9]/.test(e.key)) return
      if (forText(e)) return
      const n = Number(e.key)
      if (n > PALETTE.length) return
      e.preventDefault()
      e.stopPropagation()
      latest.current(n === 0 ? undefined : PALETTE[n - 1])
    }
    // Before the icon bar's own number keys (the panel is open over it).
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  // The panel opens above the icon bar, so that the chosen object stays in view; with no room there it opens below.
  const box = useRef<HTMLDivElement>(null)
  const [below, setBelow] = useState(false)
  useLayoutEffect(() => {
    const r = box.current?.getBoundingClientRect()
    if (r && r.top < 8) setBelow(true)
  }, [])
  return (
    <div ref={box} className={`quick-palette${below ? ' below' : ''}`} role="group" aria-label={tr('色')}>
      {!line && !fillOnly && (
        <div className="pal-tabs" role="group" aria-label={tr('色の対象')}>
          <button className={`pal-tab${part === 'fill' ? ' on' : ''}`} aria-pressed={part === 'fill'} onClick={() => setPart('fill')}>
            {tr('背景')}
          </button>
          <button className={`pal-tab${part === 'stroke' ? ' on' : ''}`} aria-pressed={part === 'stroke'} onClick={() => setPart('stroke')}>
            {tr('線')}
          </button>
        </div>
      )}
      <div className="sws">
        <button className={`sw none${current ? '' : ' on'}`} aria-label={tr('色なし')} title={tr('もとの色に戻す')} onClick={() => pick(undefined)}>
          ∅<i aria-hidden="true">0</i>
        </button>
        {PALETTE.map((c, i) => (
          <button
            key={c}
            className={`sw${current === c ? ' on' : ''}`}
            style={{ background: c }}
            aria-label={tr('色 {c}', { c })}
            aria-keyshortcuts={i < 9 ? String(i + 1) : undefined}
            onClick={() => pick(c)}
          >
            {i < 9 && <i aria-hidden="true">{i + 1}</i>}
          </button>
        ))}
        <label className={`sw custom${current && !PALETTE.includes(current) ? ' on' : ''}`} title={tr('好きな色')}>
          <input type="color" value={isColor(current) && current.length === 7 ? current : '#6fa8dc'} aria-label={tr('好きな色')} onChange={(e) => pick(e.target.value)} />
          <span aria-hidden="true">+</span>
        </label>
      </div>
    </div>
  )
}
