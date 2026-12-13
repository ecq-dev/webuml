import { describe, expect, it } from 'vitest'
import { htmlOfSvg, pdfOfJpeg } from './exportImage'

describe('pdfOfJpeg', () => {
  it('writes a PDF whose xref offsets point at the objects', async () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9])
    const text = await pdfOfJpeg(jpeg, 10, 20, 300, 150).text()
    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text).toContain('/MediaBox [0 0 300 150]')
    const table = text.match(/xref\n0 6\n((?:\d{10} \d{5} [nf] \n){6})/)![1].trim().split('\n')
    expect(table).toHaveLength(6)
    table.slice(1).forEach((row, i) => expect(text.slice(Number(row.slice(0, 10))).startsWith(`${i + 1} 0 obj`)).toBe(true))
    expect(Number(text.match(/startxref\n(\d+)/)![1])).toBe(text.indexOf('xref\n0 6'))
  })
})

describe('htmlOfSvg', () => {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="5"><text>あ</text></svg>'
  it('embeds the picture as an image and names the page after the diagram', () => {
    const html = htmlOfSvg(svg, 'A<B>&"', '#112233', 'ja')
    expect(html).toContain('<title>A&lt;B&gt;&amp;&quot;</title>')
    expect(html).toContain('background: #112233')
    const b64 = html.match(/src="data:image\/svg\+xml;base64,([^"]+)"/)![1]
    expect(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))).toBe(svg)
    expect(html).toContain('<html lang="ja">')
  })
  it('does not trust the title or the colour to stay out of the markup', () => {
    const html = htmlOfSvg(svg, '</title><script>x</script>', 'red;}</style>', 'en')
    expect(html).not.toContain('<script>x</script>')
    expect(html).not.toContain('</style><')
  })
})
