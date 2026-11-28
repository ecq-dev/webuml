import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
// Before our own styles, which adjust it (the boards load later).
import '@xyflow/react/dist/style.css'
import './index.css'
import App from './App.tsx'
import { applyTheme } from './theme'

applyTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// Not in the Chrome extension build (scripts/build-extension.mjs): its files are inside the extension and it has no service worker.
if (import.meta.env.PROD && !import.meta.env.VITE_EXTENSION && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // A new release is looked for at start, whenever the window comes back to the front, and hourly (installed apps stay open for days).
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        const check = () => reg.update().catch(() => {})
        document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check())
        setInterval(check, 60 * 60 * 1000)
      })
      .catch(() => {})
  })
  // When a new version takes over, reload once so the open window runs it (work is saved as it is edited).
  const had = !!navigator.serviceWorker.controller
  let reloaded = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!had || reloaded) return
    reloaded = true
    location.reload()
  })
}
