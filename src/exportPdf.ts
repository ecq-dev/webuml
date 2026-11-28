import { keepDrawing, type Frame } from './exportImage'

// PDF output with real vectors and real text, for every diagram kind. Nothing here knows about a particular
// diagram: the picture on the React Flow canvas is read as plain HTML and SVG (boxes with background / border /
// radius / shadow, text, SVG shapes) and replayed as PDF drawing commands. Images, gradients and blurred
// shadows are not drawn. Text is set in the app's own fonts (the Google Fonts slices the page uses), embedded as
// subsets, so it can be selected, copied and searched.

const K = 0.75 // CSS px -> PDF points

// ---- fonts ------------------------------------------------------------------------------------------------

export interface Face {
  family: string
  weight: number
  ranges: [number, number][]
  url: string
}

const parseRange = (part: string): [number, number] | null => {
  const m = part.trim().match(/^U\+([0-9a-f?]+)(?:-([0-9a-f]+))?$/i)
  if (!m) return null
  const lo = parseInt(m[1].replace(/\?/g, '0'), 16)
  return [lo, m[2] ? parseInt(m[2], 16) : parseInt(m[1].replace(/\?/g, 'F'), 16)]
}

// The @font-face rules of a stylesheet's text (Google Fonts serves one rule per unicode-range slice).
export function parseFaces(css: string): Face[] {
  const out: Face[] = []
  for (const m of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const b = m[1]
    const family = b.match(/font-family:\s*['"]?([^;'"]+)['"]?\s*;/)?.[1]?.trim()
    const url = b.match(/url\(([^)]+)\)/)?.[1]?.replace(/['"]/g, '')
    if (!family || !url) continue
    const range = b.match(/unicode-range:\s*([^;]+);/)?.[1]
    out.push({
      family,
      weight: parseInt(b.match(/font-weight:\s*(\d+)/)?.[1] ?? '400', 10),
      ranges: range ? (range.split(',').map(parseRange).filter(Boolean) as [number, number][]) : [[0, 0x10ffff]],
      url,
    })
  }
  return out
}

// The slice that draws `cp`: the first family of the CSS font stack that has it (then the other families of the page), at the nearest weight.
export function pickFace(faces: Face[], families: string[], weight: number, cp: number): Face | null {
  const order = [...families, ...faces.map((f) => f.family)]
  for (const fam of new Set(order)) {
    const hits = faces.filter((f) => f.family === fam && f.ranges.some(([lo, hi]) => cp >= lo && cp <= hi))
    if (hits.length) return hits.reduce((a, b) => (Math.abs(b.weight - weight) < Math.abs(a.weight - weight) ? b : a))
  }
  return null
}

let facesCache: Promise<Face[]> | null = null
function loadFaces(): Promise<Face[]> {
  facesCache ??= (async () => {
    const links = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href*="fonts.googleapis.com"]')]
    const texts = await Promise.all(links.map((l) => fetch(l.href).then((r) => r.text())))
    return texts.flatMap(parseFaces)
  })().catch((e) => {
    facesCache = null
    throw e
  })
  return facesCache
}

const fontBytes = new Map<string, Promise<Uint8Array>>()
const fetchFont = (url: string) => {
  let p = fontBytes.get(url)
  if (!p) {
    // The slices are WOFF2; PDF embeds TrueType, so they are decoded first (the font tools cannot subset WOFF2 correctly).
    p = Promise.all([fetch(url).then(async (r) => new Uint8Array(await r.arrayBuffer())), import('woff2-encoder/decompress')]).then(([woff2, m]) => m.default(woff2))
    fontBytes.set(url, p)
  }
  return p
}

// ---- colours ----------------------------------------------------------------------------------------------

interface Rgba {
  r: number
  g: number
  b: number
  a: number
}

// Any CSS colour the browser understands (including color-mix and color()) is read back from a canvas pixel.
const pixel = (() => {
  let ctx: CanvasRenderingContext2D | null = null
  const cache = new Map<string, Rgba>()
  return (css: string): Rgba => {
    const hit = cache.get(css)
    if (hit) return hit
    ctx ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = '#000'
    ctx.fillStyle = css
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
    const c = { r: r / 255, g: g / 255, b: b / 255, a: a / 255 }
    cache.set(css, c)
    return c
  }
})()

const visible = (css: string): Rgba | undefined => {
  if (!css || css === 'none' || css === 'transparent') return undefined
  const c = pixel(css)
  return c.a > 0 ? c : undefined
}

// ---- paths ------------------------------------------------------------------------------------------------

export type Seg = { c: 'M' | 'L' | 'C' | 'Q' | 'Z'; p: number[] }

// SVG path data as absolute M / L / C / Q / Z segments (S and T are expanded; arcs become a line to their end point).
export function parsePath(d: string): Seg[] {
  const tokens = d.match(/[MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []
  const out: Seg[] = []
  let i = 0
  let cmd = ''
  let x = 0
  let y = 0
  let sx = 0
  let sy = 0
  let cx = 0 // last control point, for S and T
  let cy = 0
  let last = ''
  const num = () => parseFloat(tokens[i++])
  while (i < tokens.length) {
    if (/[A-Za-z]/.test(tokens[i])) cmd = tokens[i++]
    else if (cmd === 'M') cmd = 'L'
    else if (cmd === 'm') cmd = 'l'
    const rel = cmd === cmd.toLowerCase()
    const ox = rel ? x : 0
    const oy = rel ? y : 0
    const C = cmd.toUpperCase()
    if (C === 'Z') {
      out.push({ c: 'Z', p: [] })
      x = sx
      y = sy
    } else if (C === 'M') {
      x = num() + ox
      y = num() + oy
      sx = x
      sy = y
      out.push({ c: 'M', p: [x, y] })
    } else if (C === 'L') {
      x = num() + ox
      y = num() + oy
      out.push({ c: 'L', p: [x, y] })
    } else if (C === 'H') {
      x = num() + ox
      out.push({ c: 'L', p: [x, y] })
    } else if (C === 'V') {
      y = num() + oy
      out.push({ c: 'L', p: [x, y] })
    } else if (C === 'C' || C === 'S') {
      let x1 = x
      let y1 = y
      if (C === 'C') {
        x1 = num() + ox
        y1 = num() + oy
      } else if (last === 'C') {
        x1 = 2 * x - cx
        y1 = 2 * y - cy
      }
      const x2 = num() + ox
      const y2 = num() + oy
      const ex = num() + ox
      const ey = num() + oy
      out.push({ c: 'C', p: [x1, y1, x2, y2, ex, ey] })
      cx = x2
      cy = y2
      x = ex
      y = ey
    } else if (C === 'Q' || C === 'T') {
      let x1 = x
      let y1 = y
      if (C === 'Q') {
        x1 = num() + ox
        y1 = num() + oy
      } else if (last === 'Q') {
        x1 = 2 * x - cx
        y1 = 2 * y - cy
      }
      const ex = num() + ox
      const ey = num() + oy
      out.push({ c: 'Q', p: [x1, y1, ex, ey] })
      cx = x1
      cy = y1
      x = ex
      y = ey
    } else if (C === 'A') {
      i += 5
      x = num() + ox
      y = num() + oy
      out.push({ c: 'L', p: [x, y] })
    } else {
      break
    }
    last = C
  }
  return out
}

const ELLIPSE = 0.5523
const ellipse = (cx: number, cy: number, rx: number, ry: number): Seg[] => [
  { c: 'M', p: [cx + rx, cy] },
  { c: 'C', p: [cx + rx, cy + ry * ELLIPSE, cx + rx * ELLIPSE, cy + ry, cx, cy + ry] },
  { c: 'C', p: [cx - rx * ELLIPSE, cy + ry, cx - rx, cy + ry * ELLIPSE, cx - rx, cy] },
  { c: 'C', p: [cx - rx, cy - ry * ELLIPSE, cx - rx * ELLIPSE, cy - ry, cx, cy - ry] },
  { c: 'C', p: [cx + rx * ELLIPSE, cy - ry, cx + rx, cy - ry * ELLIPSE, cx + rx, cy] },
  { c: 'Z', p: [] },
]

// A rectangle with its own radius at each corner (top-left, top-right, bottom-right, bottom-left).
export function roundRect(x: number, y: number, w: number, h: number, r: [number, number, number, number]): Seg[] {
  const max = Math.min(w, h) / 2
  const [tl, tr, br, bl] = r.map((v) => Math.max(0, Math.min(v, max)))
  const k = 1 - ELLIPSE
  return [
    { c: 'M', p: [x + tl, y] },
    { c: 'L', p: [x + w - tr, y] },
    { c: 'C', p: [x + w - tr * k, y, x + w, y + tr * k, x + w, y + tr] },
    { c: 'L', p: [x + w, y + h - br] },
    { c: 'C', p: [x + w, y + h - br * k, x + w - br * k, y + h, x + w - br, y + h] },
    { c: 'L', p: [x + bl, y + h] },
    { c: 'C', p: [x + bl * k, y + h, x, y + h - bl * k, x, y + h - bl] },
    { c: 'L', p: [x, y + tl] },
    { c: 'C', p: [x, y + tl * k, x + tl * k, y, x + tl, y] },
    { c: 'Z', p: [] },
  ]
}

// Segments as SVG path data in points (the page's y axis points down here; the drawing call flips it).
const svgOf = (segs: Seg[]) => segs.map((s) => s.c + s.p.map((n) => +(n * K).toFixed(3)).join(' ')).join('')

// ---- the scene --------------------------------------------------------------------------------------------

interface Paint {
  fill?: Rgba
  stroke?: Rgba
  width?: number // px
  dash?: number[] // px
  cap?: 0 | 1 | 2
  alpha: number
}
type PathOp = { k: 'path'; segs: Seg[] } & Paint
type TextOp = { k: 'text'; str: string; x: number; top: number; h: number; size: number; face: Face; color: Rgba; alpha: number; underline: boolean }
type Op = PathOp | TextOp

interface Ctx {
  faces: Face[]
  ops: Op[]
  // client px -> frame px
  at: (clientX: number, clientY: number) => [number, number]
  zoom: number
}

const px = (s: string) => parseFloat(s) || 0
const families = (stack: string) => stack.split(',').map((s) => s.trim().replace(/^["']|["']$/g, ''))

// A box (HTML element): shadows, background, border.
function drawBox(el: Element, cs: CSSStyleDeclaration, alpha: number, c: Ctx) {
  const r = el.getBoundingClientRect()
  if (!r.width || !r.height) return
  const [x, y] = c.at(r.left, r.top)
  const w = r.width / c.zoom
  const h = r.height / c.zoom
  const radius = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((k) => {
    const v = cs.getPropertyValue(`border-${k.replace(/[A-Z]/g, (m, i) => (i ? '-' : '') + m.toLowerCase())}-radius`)
    return v.endsWith('%') ? (parseFloat(v) / 100) * w : px(v)
  }) as [number, number, number, number]

  // Hard shadows (no blur) are drawn as offset boxes; blurred ones are left out.
  if (cs.boxShadow && cs.boxShadow !== 'none') {
    const shadows = cs.boxShadow.split(/,(?![^(]*\))/).map((s) => s.trim())
    for (const s of shadows.reverse()) {
      if (/\binset\b/.test(s)) continue
      const color = s.match(/(?:rgba?|color|hsla?)\([^)]*\)|#[0-9a-f]+/i)?.[0]
      const nums = (s.replace(color ?? '', '').match(/-?\d*\.?\d+px|\b0\b/g) ?? []).map(parseFloat)
      const [ox = 0, oy = 0, blur = 0, spread = 0] = nums
      const col = color && visible(color)
      if (!col || blur > 0.5) continue
      c.ops.push({ k: 'path', segs: roundRect(x + ox - spread, y + oy - spread, w + spread * 2, h + spread * 2, radius.map((v) => v + spread) as [number, number, number, number]), fill: col, alpha })
    }
  }

  const bg = visible(cs.backgroundColor)
  if (bg) c.ops.push({ k: 'path', segs: roundRect(x, y, w, h, radius), fill: bg, alpha })

  const sides = (['top', 'right', 'bottom', 'left'] as const).map((s) => ({
    w: px(cs.getPropertyValue(`border-${s}-width`)),
    style: cs.getPropertyValue(`border-${s}-style`),
    color: visible(cs.getPropertyValue(`border-${s}-color`)),
  }))
  const live = sides.map((s) => (s.w > 0 && s.style !== 'none' && s.style !== 'hidden' && s.color ? s : null))
  const dashOf = (style: string, w: number) => (style === 'dashed' ? [w * 3, w * 3] : style === 'dotted' ? [w, w * 1.5] : undefined)
  if (live.every(Boolean) && sides.every((s) => s.w === sides[0].w && s.style === sides[0].style && s.color?.r === sides[0].color?.r && s.color?.g === sides[0].color?.g && s.color?.b === sides[0].color?.b)) {
    const s = sides[0]
    const i = s.w / 2
    c.ops.push({ k: 'path', segs: roundRect(x + i, y + i, w - s.w, h - s.w, radius.map((v) => Math.max(0, v - i)) as [number, number, number, number]), stroke: s.color, width: s.w, dash: dashOf(s.style, s.w), alpha: alpha * (s.color?.a ?? 1) })
    return
  }
  const line = (s: (typeof sides)[number] | null, x0: number, y0: number, x1: number, y1: number) => {
    if (s) c.ops.push({ k: 'path', segs: [{ c: 'M', p: [x0, y0] }, { c: 'L', p: [x1, y1] }], stroke: s.color, width: s.w, dash: dashOf(s.style, s.w), alpha: alpha * (s.color?.a ?? 1) })
  }
  line(live[0], x, y + (live[0]?.w ?? 0) / 2, x + w, y + (live[0]?.w ?? 0) / 2)
  line(live[1], x + w - (live[1]?.w ?? 0) / 2, y, x + w - (live[1]?.w ?? 0) / 2, y + h)
  line(live[2], x, y + h - (live[2]?.w ?? 0) / 2, x + w, y + h - (live[2]?.w ?? 0) / 2)
  line(live[3], x + (live[3]?.w ?? 0) / 2, y, x + (live[3]?.w ?? 0) / 2, y + h)
}

// Characters with their on-screen boxes become runs (one per line and font slice), each one a PDF text string.
interface Glyph {
  ch: string
  left: number // client px
  top: number
  h: number
}
function pushRuns(glyphs: Glyph[], size: number, weight: number, stack: string, color: Rgba, alpha: number, underline: boolean, c: Ctx) {
  const fams = families(stack)
  interface Run {
    str: string
    left: number
    top: number
    h: number
    face: Face
  }
  const open: { run: Run | null } = { run: null }
  const end = () => {
    const r = open.run
    if (!r) return
    const [x, top] = c.at(r.left, r.top)
    c.ops.push({ k: 'text', str: r.str, x, top, h: r.h / c.zoom, size, face: r.face, color, alpha, underline })
    open.run = null
  }
  for (const g of glyphs) {
    const cp = g.ch.codePointAt(0)!
    const face: Face | null = /\s/.test(g.ch) && open.run ? open.run.face : pickFace(c.faces, fams, weight, cp)
    if (!face) {
      end()
      continue
    }
    const r = open.run
    if (r && r.face === face && Math.abs(g.top - r.top) < size * 0.5 * c.zoom) {
      r.str += g.ch
    } else {
      end()
      open.run = { str: g.ch, left: g.left, top: g.top, h: g.h, face }
    }
  }
  end()
}

function drawText(node: Text, el: Element, cs: CSSStyleDeclaration, alpha: number, c: Ctx) {
  const s = node.data
  if (!s.trim()) return
  const color = visible(el instanceof SVGElement ? cs.fill : cs.color)
  if (!color) return
  const upper = cs.textTransform === 'uppercase'
  const range = document.createRange()
  const glyphs: Glyph[] = []
  for (let i = 0; i < s.length; ) {
    const len = (s.codePointAt(i) ?? 0) > 0xffff ? 2 : 1
    range.setStart(node, i)
    range.setEnd(node, i + len)
    const r = range.getClientRects()[0]
    if (r) glyphs.push({ ch: upper ? s.slice(i, i + len).toUpperCase() : s.slice(i, i + len), left: r.left, top: r.top, h: r.height })
    i += len
  }
  pushRuns(glyphs, px(cs.fontSize), parseInt(cs.fontWeight, 10) || 400, cs.fontFamily, color, alpha * color.a, cs.textDecorationLine.includes('underline'), c)
}

// A text field's value is not in the DOM as text: lay it out line by line here.
function drawField(el: HTMLInputElement | HTMLTextAreaElement, cs: CSSStyleDeclaration, alpha: number, c: Ctx) {
  const color = visible(cs.color)
  if (!color || !el.value) return
  const r = el.getBoundingClientRect()
  const size = px(cs.fontSize)
  const ctx = document.createElement('canvas').getContext('2d')!
  ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
  const z = c.zoom
  const padL = px(cs.paddingLeft) + px(cs.borderLeftWidth)
  const padT = px(cs.paddingTop) + px(cs.borderTopWidth)
  const inner = r.width / z - padL - px(cs.paddingRight) - px(cs.borderRightWidth)
  const lineH = cs.lineHeight === 'normal' ? size * 1.3 : px(cs.lineHeight)
  const multi = el instanceof HTMLTextAreaElement
  const lines: string[] = []
  for (const para of (multi ? el.value : el.value.replace(/\n/g, ' ')).split('\n')) {
    let line = ''
    let wLine = 0
    for (const ch of para) {
      const cw = ctx.measureText(ch).width
      if (multi && line && wLine + cw > inner) {
        lines.push(line)
        line = ''
        wLine = 0
      }
      line += ch
      wLine += cw
    }
    lines.push(line)
  }
  const top0 = multi ? padT : Math.max(padT, (r.height / z - lineH) / 2)
  lines.forEach((line, n) => {
    const glyphs: Glyph[] = []
    let x = padL
    for (const ch of line) {
      glyphs.push({ ch, left: r.left + x * z, top: r.top + (top0 + n * lineH + (lineH - size * 1.3) / 2) * z, h: size * 1.3 * z })
      x += ctx.measureText(ch).width
    }
    pushRuns(glyphs, size, parseInt(cs.fontWeight, 10) || 400, cs.fontFamily, color, alpha * color.a, false, c)
  })
}

const SKIP = new Set(['defs', 'marker', 'clippath', 'mask', 'symbol', 'pattern', 'style', 'script', 'title', 'desc', 'lineargradient', 'radialgradient', 'filter'])

// An SVG shape: its geometry in local coordinates goes through the element's matrix to the frame.
function drawShape(el: SVGGraphicsElement, cs: CSSStyleDeclaration, alpha: number, c: Ctx) {
  const tag = el.tagName.toLowerCase()
  const n = (a: string) => parseFloat(el.getAttribute(a) ?? '0') || 0
  let segs: Seg[]
  if (tag === 'path') segs = parsePath(el.getAttribute('d') ?? '')
  else if (tag === 'line') segs = [{ c: 'M', p: [n('x1'), n('y1')] }, { c: 'L', p: [n('x2'), n('y2')] }]
  else if (tag === 'rect') {
    const rx = n('rx') || n('ry')
    segs = roundRect(n('x'), n('y'), n('width'), n('height'), [rx, rx, rx, rx])
  } else if (tag === 'circle') segs = ellipse(n('cx'), n('cy'), n('r'), n('r'))
  else if (tag === 'ellipse') segs = ellipse(n('cx'), n('cy'), n('rx'), n('ry'))
  else if (tag === 'polyline' || tag === 'polygon') {
    const v = (el.getAttribute('points') ?? '').trim().split(/[\s,]+/).map(parseFloat)
    segs = []
    for (let i = 0; i + 1 < v.length; i += 2) segs.push({ c: i ? 'L' : 'M', p: [v[i], v[i + 1]] })
    if (tag === 'polygon') segs.push({ c: 'Z', p: [] })
  } else return
  if (!segs.length) return
  const m = el.getScreenCTM()
  if (!m) return
  const map = (px0: number, py0: number) => c.at(m.a * px0 + m.c * py0 + m.e, m.b * px0 + m.d * py0 + m.f)
  const out = segs.map((s): Seg => {
    const p: number[] = []
    for (let i = 0; i + 1 < s.p.length; i += 2) p.push(...map(s.p[i], s.p[i + 1]))
    return { c: s.c, p }
  })
  const scale = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) / c.zoom
  const fill = tag === 'line' || tag === 'polyline' ? undefined : visible(cs.fill)
  const stroke = visible(cs.stroke)
  if (!fill && !stroke) return
  const dash = cs.strokeDasharray && cs.strokeDasharray !== 'none' ? cs.strokeDasharray.split(/[\s,]+/).map((v) => parseFloat(v) * scale) : undefined
  const fo = parseFloat(cs.fillOpacity)
  const so = parseFloat(cs.strokeOpacity)
  c.ops.push({
    k: 'path',
    segs: out,
    fill,
    stroke,
    width: px(cs.strokeWidth) * scale,
    dash: dash?.every((v) => v > 0) ? dash : undefined,
    cap: cs.strokeLinecap === 'round' ? 1 : cs.strokeLinecap === 'square' ? 2 : 0,
    alpha: alpha * (fill ? (Number.isNaN(fo) ? 1 : fo) * fill.a : (Number.isNaN(so) ? 1 : so) * (stroke?.a ?? 1)),
  })
}

function walk(el: Element, alpha: number, c: Ctx) {
  if (!(el instanceof HTMLElement || el instanceof SVGElement)) return
  if (!keepDrawing(el as HTMLElement)) return
  const tag = el.tagName.toLowerCase()
  if (SKIP.has(tag)) return
  const cs = getComputedStyle(el)
  if (cs.display === 'none') return
  const a = alpha * (parseFloat(cs.opacity) || 0)
  if (a <= 0) return
  const hidden = cs.visibility === 'hidden' || cs.visibility === 'collapse'
  if (el instanceof SVGElement) {
    if (!hidden && el instanceof SVGGraphicsElement && !['svg', 'g', 'text', 'tspan', 'foreignobject', 'use', 'image'].includes(tag)) drawShape(el, cs, a, c)
  } else if (!hidden) {
    drawBox(el, cs, a, c)
    if (el instanceof HTMLTextAreaElement || el instanceof HTMLInputElement) {
      drawField(el, cs, a, c)
      return
    }
  }
  for (const child of el.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) {
      if (!hidden && tag !== 'svg' && tag !== 'g') drawText(child as Text, el, cs, a, c)
    } else if (child.nodeType === Node.ELEMENT_NODE) walk(child as Element, a, c)
  }
}

// ---- the document -----------------------------------------------------------------------------------------

// The order a browser paints the canvas in: by z-index, ties in document order. The layers (edges, labels, nodes) make no stacking
// context of their own, so a frame at z-index -1 lies under the arrows although its layer comes after theirs.
export const byStacking = <T,>(items: T[], z: (item: T) => number) =>
  items
    .map((item, i) => ({ item, i, z: z(item) }))
    .sort((a, b) => a.z - b.z || a.i - b.i)
    .map((x) => x.item)

export async function pdfOfFrame(f: Frame): Promise<Blob> {
  const flow = f.el.closest('.react-flow') as HTMLElement
  const m = new DOMMatrix(getComputedStyle(f.el).transform)
  const zoom = m.a || 1
  const origin = flow.getBoundingClientRect()
  const faces = await loadFaces()
  if (!faces.length) throw new Error('no fonts')
  const c: Ctx = { faces, ops: [], zoom, at: (x, y) => [(x - origin.left - m.e) / zoom - f.x, (y - origin.top - m.f) / zoom - f.y] }
  const painted = [...f.el.children].flatMap((layer) => [...layer.children])
  for (const el of byStacking(painted, (e) => parseInt(getComputedStyle(e).zIndex) || 0)) walk(el, 1, c)

  const { PDFDocument, rgb } = await import('pdf-lib')
  const fontkit = (await import('@pdf-lib/fontkit')).default
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  doc.setCreator('WebUML')
  const W = f.w * K
  const H = f.h * K
  const page = doc.addPage([W, H])
  const bg = pixel(f.background)
  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: rgb(bg.r, bg.g, bg.b) })

  const urls = [...new Set(c.ops.flatMap((o) => (o.k === 'text' ? [o.face.url] : [])))]
  const fonts = new Map<string, Awaited<ReturnType<typeof doc.embedFont>>>()
  await Promise.all(urls.map(async (u) => fonts.set(u, await doc.embedFont(await fetchFont(u), { subset: true }))))

  for (const o of c.ops) {
    if (o.k === 'path') {
      const strokeOk = o.stroke && o.width && o.width > 0
      page.drawSvgPath(svgOf(o.segs), {
        x: 0,
        y: H,
        scale: 1,
        color: o.fill ? rgb(o.fill.r, o.fill.g, o.fill.b) : undefined,
        opacity: o.alpha,
        borderColor: strokeOk ? rgb(o.stroke!.r, o.stroke!.g, o.stroke!.b) : undefined,
        borderWidth: strokeOk ? o.width! * K : 0,
        borderOpacity: o.alpha,
        borderDashArray: strokeOk && o.dash ? o.dash.map((v) => v * K) : undefined,
        borderLineCap: o.cap,
      })
    } else {
      const font = fonts.get(o.face.url)!
      const asc = font.heightAtSize(1, { descender: false })
      const total = font.heightAtSize(1)
      // The text's line box is split between ascent and descent the way the font does it.
      const baseline = o.top + (o.h * asc) / total
      const x = o.x * K
      const y = H - baseline * K
      const color = rgb(o.color.r, o.color.g, o.color.b)
      page.drawText(o.str, { x, y, size: o.size * K, font, color, opacity: o.alpha })
      if (o.underline) {
        const w = font.widthOfTextAtSize(o.str, o.size * K)
        page.drawLine({ start: { x, y: y - o.size * K * 0.12 }, end: { x: x + w, y: y - o.size * K * 0.12 }, thickness: Math.max(0.5, o.size * K * 0.06), color, opacity: o.alpha })
      }
    }
  }
  return new Blob([(await doc.save()) as BlobPart], { type: 'application/pdf' })
}
