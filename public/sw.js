const CACHE = 'webuml-v4'

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      const res = await fetch('./', { cache: 'reload' })
      const html = await res.clone().text()
      const assets = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map((m) => m[1])
      await cache.put('./', res)
      await cache.addAll([...new Set([...assets, './manifest.webmanifest', './icon-192.png', './icon-512.png'])])
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET' || !req.url.startsWith('http')) return
  const sameOrigin = new URL(req.url).origin === self.location.origin
  const isFont = /fonts\.(googleapis|gstatic)\.com$/.test(new URL(req.url).hostname)
  if (!sameOrigin && !isFont) return
  // Plugin files are fetched on demand and must not be served stale from the cache.
  if (sameOrigin && new URL(req.url).pathname.includes('/plugins/')) return
  // The server's API (when the app is served by the WebUML server) is never kept: a project read from the cache would be an old one.
  if (sameOrigin && /(^|\/)api\//.test(new URL(req.url).pathname)) return

  if (req.mode === 'navigate') {
    e.respondWith(
      // no-cache: always revalidate with the server, so a restart picks up a new release (no Cache-Control is sent).
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          const copy = res.clone()
          caches.open(CACHE).then((c) => c.put('./', copy))
          return res
        })
        .catch(() => caches.match('./')),
    )
    return
  }

  e.respondWith(
    // ignoreVary: a module script is requested with an Origin header, what was kept here maybe not; the file names change with their content anyway.
    caches.match(req, { ignoreVary: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok || res.type === 'opaque') {
            const copy = res.clone()
            caches.open(CACHE).then((c) => c.put(req, copy))
          }
          return res
        }),
    ),
  )
})
