// Small helpers used everywhere (ids, colours, files, clipboard).

// crypto.randomUUID only exists in secure contexts (https / localhost), not on http://<LAN-ip>.
export const uid = () =>
  typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (Number(c) ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (Number(c) / 4)))).toString(16))

export const PALETTE = ['#e57373', '#f0a35e', '#e9c46a', '#7cc47c', '#5fb3b3', '#6fa8dc', '#a58bd6', '#d98bb5']

export const tint = (color: string, pct: number, base: string) => `color-mix(in srgb, ${color} ${pct}%, ${base})`

export const download = (filename: string, text: string, mime: string) => downloadBlob(filename, new Blob([text], { type: mime }))

export function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    try {
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      ta.remove()
    }
  }
}
