import { lazy, type ComponentType } from 'react'
import type { BoardProps } from './types'

// The screens of a kind load when first needed, so the app starts fast however many kinds there are.
type Board = ComponentType<BoardProps<any>>
const loaders: (() => Promise<unknown>)[] = []

export function lazyBoard(load: () => Promise<Board>) {
  loaders.push(load)
  return lazy(() => load().then((Component) => ({ default: Component })))
}

// Any other part of the screen that is loaded when first needed (the code editor).
export function lazyView<P>(load: () => Promise<ComponentType<P>>) {
  loaders.push(load)
  return lazy(() => load().then((Component) => ({ default: Component })))
}

// When the service worker has taken over the page (or there is none, or it takes too long).
const whenControlled = () =>
  new Promise<void>((done) => {
    const sw = navigator.serviceWorker
    if (!sw || sw.controller) return done()
    sw.addEventListener('controllerchange', () => done(), { once: true })
    setTimeout(done, 10000)
  })

// Once the app is up, the other kinds' screens are fetched in the background, so that every kind works offline too (the service worker keeps what it fetches).
// On the very first visit, what was loaded before it took over is fetched once more for it to keep.
export async function preloadBoards() {
  if (!import.meta.env.VITE_EXTENSION) await whenControlled()
  await Promise.all(loaders.map((load) => load().catch(() => {})))
  const loaded = performance.getEntriesByType('resource').map((e) => e.name)
  await Promise.all(loaded.filter((url) => url.includes('/assets/')).map((url) => fetch(url).catch(() => {})))
}
