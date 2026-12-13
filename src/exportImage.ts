import { toCanvas, toPng, toSvg } from 'html-to-image'

// Image / PDF output shared by every diagram kind: whatever diagram is open is drawn on a React Flow canvas,
// so the picture is taken from that canvas, cropped to the nodes and edges (not to the window).
export type ImageFormat = 'png' | 'svg' | 'pdf' | 'html'

const PAD = 32
const MAX_SIDE = 8000 // px of the produced bitmap; larger diagrams are drawn at a lower resolution

export interface Frame {
  el: HTMLElement
  x: number
  y: number
  w: number
  h: number
  background: string
}

// The area covered by everything drawn on the canvas, in the canvas's own (unzoomed) coordinates.
export function measure(root: ParentNode = document): Frame | null {
  const flow = root.querySelector<HTMLElement>('.react-flow')
  const el = flow?.querySelector<HTMLElement>('.react-flow__viewport')
  if (!flow || !el) return null
  const m = new DOMMatrix(getComputedStyle(el).transform)
  const zoom = m.a || 1
  const origin = flow.getBoundingClientRect()
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  const parts = flow.querySelectorAll('.react-flow__node, .react-flow__edge-path, .react-flow__edgelabel-renderer > * > *')
  for (const p of parts) {
    const r = p.getBoundingClientRect()
    if (!r.width && !r.height) continue
    x0 = Math.min(x0, (r.left - origin.left - m.e) / zoom)
    y0 = Math.min(y0, (r.top - origin.top - m.f) / zoom)
    x1 = Math.max(x1, (r.right - origin.left - m.e) / zoom)
    y1 = Math.max(y1, (r.bottom - origin.top - m.f) / zoom)
  }
  if (!isFinite(x0)) return null
  const bg = getComputedStyle(flow).backgroundColor
  return { el, x: x0 - PAD, y: y0 - PAD, w: Math.ceil(x1 - x0 + PAD * 2), h: Math.ceil(y1 - y0 + PAD * 2), background: bg && bg !== 'rgba(0, 0, 0, 0)' ? bg : getComputedStyle(document.body).backgroundColor }
}

// Controls that only make sense on screen (connection handles, resize grips, a memo's delete button) stay out of the picture.
export const keepDrawing = (n: HTMLElement) => !n.matches?.('.react-flow__handle, .react-flow__resize-control, .note-bar button')

// The app bundles its fonts as many unicode-range subsets (about 1,000 @font-face rules, megabytes of data URLs).
// Embedding all of them would make every file huge, so only the subsets that contain a character on the diagram are kept.
const inRange = (range: string, cps: Set<number>) =>
  range.split(',').some((part) => {
    const m = part.trim().match(/^U\+([0-9A-F?]+)(?:-([0-9A-F]+))?$/i)
    if (!m) return false
    const lo = parseInt(m[1].replace(/\?/g, '0'), 16)
    const hi = m[2] ? parseInt(m[2], 16) : parseInt(m[1].replace(/\?/g, 'F'), 16)
    for (const c of cps) if (c >= lo && c <= hi) return true
    return false
  })

export function fontCssFor(text: string): string {
  const cps = new Set<number>([...text].map((c) => c.codePointAt(0)!))
  const out: string[] = []
  for (const sheet of document.styleSheets) {
    let rules: CSSRuleList
    try {
      rules = sheet.cssRules
    } catch {
      continue
    }
    for (const r of rules) {
      if (!(r instanceof CSSFontFaceRule)) continue
      const range = r.style.getPropertyValue('unicode-range')
      if (!range || inRange(range, cps)) out.push(r.cssText)
    }
  }
  return out.join('\n')
}

const options = (f: Frame, transparent: boolean, pixelRatio: number) => ({
  width: f.w,
  height: f.h,
  pixelRatio,
  cacheBust: true,
  fontEmbedCSS: fontCssFor(f.el.textContent ?? ''),
  backgroundColor: transparent ? undefined : f.background,
  filter: keepDrawing,
  style: { width: `${f.w}px`, height: `${f.h}px`, transform: `translate(${-f.x}px, ${-f.y}px) scale(1)` },
})

const ratioFor = (f: Frame, wanted: number) => Math.max(0.25, Math.min(wanted, MAX_SIDE / Math.max(f.w, f.h)))

const bytesOf = (dataUrl: string) => {
  const bin = atob(dataUrl.slice(dataUrl.indexOf(',') + 1))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

// html-to-image only copies computed styles onto HTML elements, so lines and arrows (SVG shapes styled by the app's
// CSS) would come out unstyled. Write the styles onto the shapes for the duration of the capture.
const SVG_PROPS = ['fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'marker-start', 'marker-mid', 'marker-end', 'font-family', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline', 'paint-order', 'visibility']

async function withSvgStyles<T>(root: HTMLElement, run: () => Promise<T>): Promise<T> {
  const saved: [Element, string | null][] = []
  for (const el of root.querySelectorAll('svg *')) {
    if (!(el instanceof SVGElement)) continue
    saved.push([el, el.getAttribute('style')])
    const cs = getComputedStyle(el)
    el.setAttribute('style', `${el.getAttribute('style') ?? ''};${SVG_PROPS.map((k) => `${k}:${cs.getPropertyValue(k)}`).join(';')}`)
  }
  try {
    return await run()
  } finally {
    for (const [el, st] of saved) st === null ? el.removeAttribute('style') : el.setAttribute('style', st)
  }
}

// Draws with the light colours even when the screen is dark (paper is white), then puts the screen's theme back.
async function inLightTheme<T>(run: () => Promise<T>): Promise<T> {
  const root = document.documentElement
  const flows = [...document.querySelectorAll('.react-flow.dark')]
  const before = root.getAttribute('data-theme')
  root.dataset.theme = 'light'
  for (const e of flows) e.classList.replace('dark', 'light')
  try {
    return await run()
  } finally {
    // Back to the chosen theme (auto has no attribute), not just "none".
    if (before === null) root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', before)
    for (const e of flows) e.classList.replace('light', 'dark')
  }
}

export async function renderImage(format: ImageFormat, opts: { transparent?: boolean; scale?: number; light?: boolean; title?: string } = {}): Promise<Blob> {
  const take = () => {
    const f = measure()
    if (!f) throw new Error('empty')
    return withSvgStyles(f.el, () => draw(f, format, opts))
  }
  return opts.light ? inLightTheme(take) : take()
}

// One diagram as SVG for a page that holds several (the project HTML): in the light colours, without the fonts (the page carries them once), no background of its own.
export async function captureSvg(): Promise<{ svg: string; w: number; h: number; text: string } | null> {
  const take = async () => {
    const f = measure()
    if (!f) return null
    return withSvgStyles(f.el, async () => {
      const url = await toSvg(f.el, { ...options(f, false, 1), fontEmbedCSS: '' })
      return { svg: decodeURIComponent(url.slice(url.indexOf(',') + 1)), w: f.w, h: f.h, text: f.el.textContent ?? '' }
    })
  }
  return inLightTheme(take)
}

// Waits until the canvas shows a diagram that stays the same for two looks (a board loads late, and nodes are put in place a moment after).
export async function waitForFrame(diagramId: string, timeoutMs = 3000, minMs = 350): Promise<boolean> {
  const start = Date.now()
  let last = ''
  while (Date.now() - start < timeoutMs) {
    await new Promise((r) => setTimeout(r, 120))
    // The canvas of that diagram (the stage names the diagram it shows), not the one before it.
    const f = document.querySelector(`.stage[data-diagram="${CSS.escape(diagramId)}"] .react-flow`) ? measure() : null
    const key = f ? `${f.w}x${f.h}:${document.querySelectorAll('.react-flow__node').length}` : ''
    if (f && key === last && Date.now() - start >= minMs) return true
    last = key
  }
  return false
}

async function draw(f: Frame, format: ImageFormat, opts: { transparent?: boolean; scale?: number; light?: boolean; title?: string }): Promise<Blob> {
  const ratio = ratioFor(f, opts.scale ?? 2)
  if (format === 'html') {
    const url = await toSvg(f.el, options(f, false, 1))
    const svg = decodeURIComponent(url.slice(url.indexOf(',') + 1))
    return new Blob([htmlOfSvg(svg, opts.title ?? '', f.background ?? '#ffffff', document.documentElement.lang || 'en')], { type: 'text/html' })
  }
  if (format === 'svg') {
    const url = await toSvg(f.el, options(f, !!opts.transparent, 1))
    return new Blob([decodeURIComponent(url.slice(url.indexOf(',') + 1))], { type: 'image/svg+xml' })
  }
  if (format === 'png') return new Blob([bytesOf(await toPng(f.el, options(f, !!opts.transparent, ratio)))], { type: 'image/png' })
  // PDF: one page the size of the diagram, drawn as vectors with real text; if that fails (fonts could not be fetched, ...) a JPEG of it.
  try {
    const { pdfOfFrame } = await import('./exportPdf')
    return await pdfOfFrame(f)
  } catch (e) {
    console.warn('vector PDF failed, using an image', e)
  }
  const canvas = await toCanvas(f.el, options(f, false, ratioFor(f, 2)))
  return pdfOfJpeg(bytesOf(canvas.toDataURL('image/jpeg', 0.95)), canvas.width, canvas.height, f.w * 0.75, f.h * 0.75)
}

const escapeHtml = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const base64Utf8 = (s: string) => {
  const bytes = new TextEncoder().encode(s)
  let bin = ''
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(bin)
}

// One HTML file that shows the diagram (the SVG, embedded as an image so that its styles cannot touch the page) and opens by itself in any browser:
// it fits the window at first, and can be zoomed (the buttons, Ctrl + the wheel, a pinch) and scrolled.
export function htmlOfSvg(svg: string, title: string, background: string, lang: string): string {
  const name = escapeHtml(title || 'diagram')
  return `<!doctype html>
<html lang="${escapeHtml(lang)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name}</title>
<style>
html, body { margin: 0; height: 100%; background: ${escapeHtml(background)}; }
#v { position: fixed; inset: 0; overflow: auto; }
#v img { display: block; margin: 0 auto; max-width: none; }
#z { position: fixed; right: 12px; bottom: 12px; display: flex; gap: 4px; font: 14px system-ui, sans-serif; }
#z button { min-width: 36px; height: 36px; padding: 0 8px; border: 1px solid #8886; border-radius: 6px; background: #fffd; color: #222; cursor: pointer; }
</style>
</head>
<body>
<div id="v"><img id="i" alt="${name}" src="data:image/svg+xml;base64,${base64Utf8(svg)}"></div>
<div id="z"><button id="o" aria-label="-">&minus;</button><button id="f" aria-label="fit">&#x2922;</button><button id="r" aria-label="100%">100%</button><button id="p" aria-label="+">+</button></div>
<script>
(function () {
  var v = document.getElementById('v'), i = document.getElementById('i'), k = 1
  function set(n) { k = Math.max(0.05, Math.min(8, n)); i.style.width = i.naturalWidth * k + 'px'; i.style.height = i.naturalHeight * k + 'px' }
  function fit() { set(Math.min(1, (v.clientWidth - 24) / i.naturalWidth, (v.clientHeight - 24) / i.naturalHeight)) }
  function go() { fit() }
  if (i.complete && i.naturalWidth) go(); else i.addEventListener('load', go)
  document.getElementById('o').onclick = function () { set(k / 1.25) }
  document.getElementById('p').onclick = function () { set(k * 1.25) }
  document.getElementById('r').onclick = function () { set(1) }
  document.getElementById('f').onclick = fit
  v.addEventListener('wheel', function (e) { if (e.ctrlKey || e.metaKey) { e.preventDefault(); set(k * (e.deltaY < 0 ? 1.1 : 1 / 1.1)) } }, { passive: false })
})()
</script>
</body>
</html>
`
}

// A minimal single-page PDF whose page is `pageW` x `pageH` points and shows the JPEG (pixel size imgW x imgH) across all of it.
export function pdfOfJpeg(jpeg: Uint8Array, imgW: number, imgH: number, pageW: number, pageH: number): Blob {
  const enc = new TextEncoder()
  const parts: Uint8Array[] = []
  const offsets: number[] = []
  let size = 0
  const push = (b: Uint8Array | string) => {
    const u = typeof b === 'string' ? enc.encode(b) : b
    parts.push(u)
    size += u.length
  }
  const obj = (n: number, body: string, stream?: Uint8Array) => {
    offsets[n] = size
    push(`${n} 0 obj\n${body}`)
    if (stream) {
      push('\nstream\n')
      push(stream)
      push('\nendstream')
    }
    push('\nendobj\n')
  }
  const W = +pageW.toFixed(2)
  const H = +pageH.toFixed(2)
  const content = enc.encode(`q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`)
  push('%PDF-1.4\n')
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>')
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`)
  obj(4, `<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg)
  obj(5, `<< /Length ${content.length} >>`, content)
  const xref = size
  push(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map((n) => `${String(offsets[n]).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  return new Blob(parts as BlobPart[], { type: 'application/pdf' })
}
