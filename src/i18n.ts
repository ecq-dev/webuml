import en from './locales/en'
import zh from './locales/zh'

// UI text is written in Japanese in the source; tr('日本語') returns the text for the current language.
// The language is fixed while the page lives (changing it reloads), so module-level t() calls are safe.
export type Lang = 'ja' | 'en' | 'zh'
export type LangSetting = Lang | 'auto'
export const LANGS: { id: LangSetting; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'ja', label: '日本語' },
  { id: 'en', label: 'English' },
  { id: 'zh', label: '中文' },
]
const KEY = 'webuml-lang'

export const detectLang = (list: readonly string[] = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language]): Lang => {
  for (const l of list) {
    const code = l.toLowerCase()
    if (code.startsWith('ja')) return 'ja'
    if (code.startsWith('zh')) return 'zh'
    if (code.startsWith('en')) return 'en'
  }
  return 'en'
}

export const getLangSetting = (): LangSetting => {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'ja' || v === 'en' || v === 'zh') return v
  } catch {
    /* storage blocked */
  }
  return 'auto'
}
export const setLangSetting = (v: LangSetting) => {
  try {
    if (v === 'auto') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, v)
  } catch {
    /* storage blocked */
  }
}

const setting = getLangSetting()
export const lang: Lang = import.meta.env?.MODE === 'test' ? 'ja' : setting === 'auto' ? detectLang() : setting
if (typeof document !== 'undefined') document.documentElement.lang = lang

const DICT: Record<Lang, Record<string, string>> = { ja: {}, en, zh }

export const tr = (ja: string, params?: Record<string, string | number>): string => {
  let s = DICT[lang][ja] ?? ja
  if (params) for (const k in params) s = s.split(`{${k}}`).join(String(params[k]))
  return s
}
