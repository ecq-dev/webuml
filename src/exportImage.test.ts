import { describe, expect, it } from 'vitest'
import { pdfOfJpeg } from './exportImage'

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
