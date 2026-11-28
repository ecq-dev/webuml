import { tr } from '../i18n'
// Runs plugin code in a sandboxed iframe (no access to the app, its DOM or its IndexedDB) and, inside it, in a Worker
// that can be killed on a timeout. The only way in or out is postMessage. A File in `input` is passed through as is;
// the plugin can call progress(0..1) to report how far it got.

const RUNTIME = `<script>
addEventListener('message', function (e) {
  if (e.source !== parent) return
  var d = e.data
  var worker
  var done = false
  var finish = function (msg) {
    if (done) return
    done = true
    clearTimeout(timer)
    if (worker) worker.terminate()
    parent.postMessage(msg, '*')
  }
  var timer = setTimeout(function () { finish({ ok: false, error: ${JSON.stringify(tr('時間切れ({n}秒)'))}.replace('{n}', d.timeoutMs / 1000) }) }, d.timeoutMs)
  try {
    var src = 'self.progress = function (f) { postMessage({ progress: f }) };\\n' + d.code + '\\n;self.onmessage = async function (ev) { try { postMessage({ ok: true, result: await run(ev.data) }) } catch (x) { postMessage({ ok: false, error: String((x && x.message) || x) }) } }'
    worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })))
    worker.onmessage = function (m) { if (m.data && m.data.progress !== undefined) parent.postMessage({ progress: m.data.progress }, '*'); else finish(m.data) }
    worker.onerror = function (er) { finish({ ok: false, error: er.message || ${JSON.stringify(tr('プラグインでエラーが起きました'))} }) }
    worker.postMessage(d.input)
  } catch (x) {
    finish({ ok: false, error: String((x && x.message) || x) })
  }
})
parent.postMessage({ ready: true }, '*')
<\/script>`

export const sandboxHtml = (network: boolean) =>
  `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; worker-src blob:${network ? '; connect-src https:' : ''}">${RUNTIME}`

// Resolves with whatever the plugin's run(input) returned; rejects with a message for the user.
export function runInSandbox(code: string, input: unknown, opts: { network: boolean; timeoutMs?: number; onProgress?: (fraction: number) => void }): Promise<unknown> {
  const timeoutMs = opts.timeoutMs ?? 10_000
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', 'allow-scripts')
    frame.style.display = 'none'
    frame.srcdoc = sandboxHtml(opts.network)
    let settled = false
    const end = (fn: () => void) => {
      if (settled) return
      settled = true
      window.removeEventListener('message', onMessage)
      clearTimeout(guard)
      frame.remove()
      fn()
    }
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.contentWindow) return
      const d = e.data as { ready?: boolean; progress?: number; ok?: boolean; result?: unknown; error?: string }
      if (typeof d?.progress === 'number') opts.onProgress?.(Math.max(0, Math.min(1, d.progress)))
      else if (d?.ready) {
        frame.contentWindow?.postMessage({ code, input, timeoutMs }, '*')
      } else if (d?.ok) end(() => resolve(d.result))
      else end(() => reject(new Error(d?.error || tr('プラグインでエラーが起きました'))))
    }
    // The iframe itself never answering (blocked, crashed) must not hang the app.
    const guard = setTimeout(() => end(() => reject(new Error(tr('プラグインを起動できませんでした')))), timeoutMs + 3000)
    window.addEventListener('message', onMessage)
    document.body.appendChild(frame)
  })
}
