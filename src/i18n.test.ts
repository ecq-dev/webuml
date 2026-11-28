import { describe, expect, it } from 'vitest'
import { detectLang } from './i18n'
import en from './locales/en'
import zh from './locales/zh'

const sources = import.meta.glob<string>('./**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true })

// Every tr('日本語') in the source, as the string the code sees at runtime.
const keys = new Set<string>()
for (const [f, text] of Object.entries(sources)) {
  if (/\.test\.|locales|builtin/.test(f)) continue
  for (const m of text.matchAll(/\btr\('((?:[^'\\]|\\.)*)'/g)) {
    keys.add(m[1].replace(/\\n/g, '\n').replace(/\\'/g, "'"))
  }
}
const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join()

describe('i18n', () => {
  it('has English and Chinese text for every tr() call', () => {
    const miss = [...keys].filter((k) => k !== '日本語' && (!(k in en) || !(k in zh)))
    expect(miss).toEqual([])
  })
  it('keeps the {placeholders} of the original', () => {
    const bad = [...keys].filter((k) => holes(en[k] ?? k) !== holes(k) || holes(zh[k] ?? k) !== holes(k))
    expect(bad).toEqual([])
  })
  it('picks the language from the system language list', () => {
    expect(detectLang(['ja-JP', 'en'])).toBe('ja')
    expect(detectLang(['zh-CN'])).toBe('zh')
    expect(detectLang(['zh-TW', 'en'])).toBe('zh')
    expect(detectLang(['fr-FR', 'en-US'])).toBe('en')
    expect(detectLang(['fr'])).toBe('en')
  })
})
