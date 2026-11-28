import { describe, expect, it } from 'vitest'
import { byStacking, parseFaces, parsePath, pickFace, roundRect } from './exportPdf'

const CSS = `
/* japanese */
@font-face {
  font-family: 'IBM Plex Sans JP';
  font-style: normal;
  font-weight: 400;
  src: url(https://fonts.gstatic.com/s/a.woff2) format('woff2');
  unicode-range: U+3000-30ff, U+4e00-9fff;
}
@font-face {
  font-family: 'IBM Plex Sans JP';
  font-weight: 600;
  src: url(https://fonts.gstatic.com/s/b.woff2) format('woff2');
  unicode-range: U+3000-30ff, U+4e00-9fff;
}
@font-face {
  font-family: 'IBM Plex Sans JP';
  font-weight: 400;
  src: url(https://fonts.gstatic.com/s/latin.woff2) format('woff2');
  unicode-range: U+0000-00ff, U+0131;
}
@font-face {
  font-family: 'IBM Plex Mono';
  font-weight: 400;
  src: url(https://fonts.gstatic.com/s/mono.woff2) format('woff2');
  unicode-range: U+0000-00ff;
}
`

describe('PDF fonts', () => {
  const faces = parseFaces(CSS)
  it('reads every rule with its family, weight, ranges and url', () => {
    expect(faces).toHaveLength(4)
    expect(faces[0]).toMatchObject({ family: 'IBM Plex Sans JP', weight: 400, url: 'https://fonts.gstatic.com/s/a.woff2' })
    expect(faces[0].ranges).toEqual([[0x3000, 0x30ff], [0x4e00, 0x9fff]])
  })
  it('picks the slice that holds the character, in the first family of the stack', () => {
    expect(pickFace(faces, ['IBM Plex Mono', 'monospace'], 400, 'a'.codePointAt(0)!)?.url).toContain('mono')
    expect(pickFace(faces, ['IBM Plex Sans JP'], 400, 'a'.codePointAt(0)!)?.url).toContain('latin')
    // not in the mono font: the other family of the page draws it
    expect(pickFace(faces, ['IBM Plex Mono'], 400, '顧'.codePointAt(0)!)?.url).toContain('a.woff2')
  })
  it('takes the nearest weight', () => {
    expect(pickFace(faces, ['IBM Plex Sans JP'], 700, '顧'.codePointAt(0)!)?.url).toContain('b.woff2')
    expect(pickFace(faces, ['IBM Plex Sans JP'], 500, '顧'.codePointAt(0)!)?.url).toContain('a.woff2')
  })
  it('has nothing for a character no slice covers', () => {
    expect(pickFace(faces, ['IBM Plex Sans JP'], 400, 0x1f600)).toBeNull()
  })
})

describe('parsePath', () => {
  it('makes everything absolute', () => {
    expect(parsePath('M10 10 l5 0 v5 h-5 z')).toEqual([
      { c: 'M', p: [10, 10] },
      { c: 'L', p: [15, 10] },
      { c: 'L', p: [15, 15] },
      { c: 'L', p: [10, 15] },
      { c: 'Z', p: [] },
    ])
  })
  it('reads curves and numbers without separators', () => {
    expect(parsePath('M0,0C1,1 2,2 3,3Q4-4 5,5')).toEqual([
      { c: 'M', p: [0, 0] },
      { c: 'C', p: [1, 1, 2, 2, 3, 3] },
      { c: 'Q', p: [4, -4, 5, 5] },
    ])
  })
  it('treats extra pairs after M as lines', () => {
    expect(parsePath('M0 0 10 10').map((s) => s.c)).toEqual(['M', 'L'])
  })
})

describe('roundRect', () => {
  it('closes a rounded box and clamps the radius to half the short side', () => {
    const s = roundRect(0, 0, 100, 20, [50, 50, 50, 50])
    expect(s[0]).toEqual({ c: 'M', p: [10, 0] })
    expect(s[s.length - 1].c).toBe('Z')
  })
})

describe('byStacking', () => {
  it('paints a lower z-index first and keeps document order among equals', () => {
    const layers = [{ n: 'edge', z: 0 }, { n: 'label', z: 1 }, { n: 'box', z: 0 }, { n: 'lane', z: -1 }]
    expect(byStacking(layers, (l) => l.z).map((l) => l.n)).toEqual(['lane', 'edge', 'box', 'label'])
  })
})
