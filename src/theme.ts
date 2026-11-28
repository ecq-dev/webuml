// Colour scheme: follow the system, or fixed to light / dark. The choice is applied as <html data-theme> (see index.css).
export type ThemeSetting = 'auto' | 'light' | 'dark'

const KEY = 'webuml-theme'

export const getThemeSetting = (): ThemeSetting => {
  try {
    const v = localStorage.getItem(KEY)
    if (v === 'light' || v === 'dark') return v
  } catch {
    /* storage blocked */
  }
  return 'auto'
}

export const applyTheme = (v: ThemeSetting = getThemeSetting()) => {
  if (typeof document === 'undefined') return
  if (v === 'auto') document.documentElement.removeAttribute('data-theme')
  else document.documentElement.setAttribute('data-theme', v)
}

export const setThemeSetting = (v: ThemeSetting) => {
  try {
    if (v === 'auto') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, v)
  } catch {
    /* storage blocked */
  }
  applyTheme(v)
}

// What React Flow's colorMode takes.
export const flowColorMode = (): 'system' | 'light' | 'dark' => {
  const v = getThemeSetting()
  return v === 'auto' ? 'system' : v
}
