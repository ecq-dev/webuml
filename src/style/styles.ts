import type { ObjStyle } from '../types'
import { tint } from '../util'

// Colours of objects, shared by every kind of diagram (no React, so the file-format code can use it).

// A colour is stored as '#rgb' / '#rrggbb' (what a colour input gives); anything else is dropped.
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

export const isColor = (v: unknown): v is string => typeof v === 'string' && HEX.test(v)

// Reads the styles of a stored diagram: only objects with a valid colour are kept.
export function normalizeStyles(raw: unknown): Record<string, ObjStyle> {
  const out: Record<string, ObjStyle> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [id, v] of Object.entries(raw as Record<string, unknown>)) {
    const o = v as { fill?: unknown; stroke?: unknown } | null
    const style: ObjStyle = { ...(o && isColor(o.fill) ? { fill: o.fill } : {}), ...(o && isColor(o.stroke) ? { stroke: o.stroke } : {}) }
    if (style.fill || style.stroke) out[id] = style
  }
  return out
}

// Sets (or, with undefined, clears) one colour of the given objects; an object left with no colour is dropped.
export function paint(styles: Record<string, ObjStyle> | undefined, ids: string[], part: 'fill' | 'stroke', color: string | undefined): Record<string, ObjStyle> {
  const next = { ...(styles ?? {}) }
  for (const id of ids) {
    const cur = { ...(next[id] ?? {}) }
    if (color) cur[part] = color
    else delete cur[part]
    if (cur.fill || cur.stroke) next[id] = cur
    else delete next[id]
  }
  return next
}

// Drops the styles of objects that are gone.
export const pruneStyles = (styles: Record<string, ObjStyle> | undefined, alive: Set<string>): Record<string, ObjStyle> | undefined => {
  if (!styles) return styles
  const kept = Object.fromEntries(Object.entries(styles).filter(([id]) => alive.has(id)))
  return Object.keys(kept).length === Object.keys(styles).length ? styles : kept
}

// The background is mixed with the surface so that any colour stays readable in both themes (as memos always were).
export const fillOf = (color: string) => tint(color, 30, 'var(--surface)')

// The element of a node that draws its box (background and border): the one a kind names. The node's wrapper itself draws nothing.
const BOXES = ['.ent', '.cls', '.cls-pkg', '.act', '.act-lane', '.bx', '.comp', '.dep', '.st', '.tm', '.mm-topic', '.uc-oval', '.uc-boundary', '.seq-box', '.note'].join(',')
// Boxes that hold others lie behind them: their colour stays light so that the grid and lines still show through.
const HOLDERS = ['.cls-pkg', '.act-lane', '.uc-boundary', '.holds'].join(',')
// Marks drawn as a solid shape (a start dot, a bar): the background colour is their colour.
const SOLIDS = ['.act-start', '.act-bar', '.st-initial', '.act-end i', '.st-final i', '.bx-mark i'].join(',')
// Title strips of boxes, which sit a little darker than the box.
const HEADS = ['.ent-head', '.cls-pkg-title', '.act-lane-title', '.uc-boundary-title', '.bx-screen .bx-head'].join(',')

const attr = (id: string) => id.replace(/["\\]/g, '')

// The rules that give the coloured objects of a diagram their look. Boxes and memos are React Flow nodes, lines are edges;
// both carry the object's id as `data-id`, so one stylesheet reaches every kind of diagram. The shapes a kind draws
// (a box with a border, a filled mark, an outline, a stick figure) are reached by what they are made of.
export function styleSheet(styles: Record<string, ObjStyle> | undefined): string {
  if (!styles) return ''
  const rules: string[] = []
  for (const [id, s] of Object.entries(styles)) {
    const node = `.react-flow__node[data-id="${attr(id)}"]`
    const edge = `.react-flow__edge[data-id="${attr(id)}"]`
    const obj = `[data-obj="${attr(id)}"]`
    const fill = s.fill ? fillOf(s.fill) : ''
    if (fill || s.stroke) rules.push(`${node} :is(${BOXES}){${fill ? `background:${fill} !important;` : ''}${s.stroke ? `border-color:${s.stroke} !important;` : ''}}`)
    if (s.fill) {
      rules.push(
        `${node} :is(${HOLDERS}){background:color-mix(in srgb, ${s.fill} 18%, transparent) !important}`,
        `${node} :is(${HEADS}){background:${tint(s.fill, 45, 'var(--chrome)')} !important}`,
        `${node} :is(${SOLIDS}){background:${s.fill} !important}`,
        `${node} .bx-final i{background:radial-gradient(circle, ${s.fill} 0 8px, var(--surface) 9px) !important}`,
        // A shape drawn as an outline (a diamond, a parallelogram) fills its outline, not the rectangle around it.
        `${node} :is(.bx-outlined,.bx-mark){background:transparent !important}`,
        `${node} svg.bx-outline path{fill:${fill} !important}`,
        // The root of a mind map is light on a dark text colour; a chosen background changes that.
        `${node} .mm-topic{color:var(--ink) !important}`,
      )
    }
    if (s.stroke) {
      rules.push(`${node} svg:not(.react-flow__handle) :is(path,circle,ellipse,line,rect,polygon){stroke:${s.stroke} !important}`)
      rules.push(`${edge} path:not(.react-flow__edge-interaction){stroke:${s.stroke} !important}`, `${edge} .head:not(.open),${edge} .seq-dot{fill:${s.stroke} !important}`)
    }
    // Things a kind draws outside React Flow (the frames and activation bars of a sequence diagram) carry `data-obj`.
    if (fill || s.stroke) rules.push(`${obj}{${s.fill ? `background:color-mix(in srgb, ${s.fill} 14%, transparent) !important;` : ''}${s.stroke ? `border-color:${s.stroke} !important;` : ''}}`)
    // A table column is a row inside its table: its background only, and the selected row keeps the selection look.
    if (fill) rules.push(`${obj}.ent-col:not(.sel){background:${fill} !important}`, `${obj}.cls-line:not(.sel){background:${fill} !important}`)
    if (s.stroke) rules.push(`${obj} .seq-frag-cut{border-top-color:${s.stroke} !important}`)
  }
  return rules.join('\n')
}
