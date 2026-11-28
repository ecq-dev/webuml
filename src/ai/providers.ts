import type { ToolDef } from './tools'
import type { Provider } from './store'

// Talking to the services. The conversation is kept in one neutral form (Item); each service gets it in its own wire format and answers as a stream.
export type Item = { kind: 'user'; text: string } | { kind: 'assistant'; text: string; calls: Call[] } | { kind: 'tool'; id: string; name: string; output: string; isError?: boolean }
export interface Call {
  id: string
  name: string
  input: Record<string, any>
  // The arguments could not be read (the answer was cut or not JSON).
  broken?: boolean
}
export interface Turn {
  text: string
  calls: Call[]
  cut: boolean
}
export interface Endpoint {
  provider: Provider
  key: string
  model: string
  // Only for a service of your own choice ('custom': an OpenAI-style API at this address, e.g. http://localhost:11434/v1).
  baseUrl?: string
}
type Fetch = typeof fetch

// Server-sent events: the `data:` of each event.
export async function* events(res: Response): AsyncGenerator<string> {
  const reader = res.body!.getReader()
  const dec = new TextDecoder()
  let buf = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buf += dec.decode(value, { stream: true })
    let i: number
    while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
      const block = buf.slice(0, i)
      buf = buf.slice(i).replace(/^\r?\n\r?\n/, '')
      const data = block
        .split(/\r?\n/)
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trimStart())
        .join('\n')
      if (data) yield data
    }
  }
  const rest = buf
    .split(/\r?\n/)
    .filter((l) => l.startsWith('data:'))
    .map((l) => l.slice(5).trimStart())
    .join('\n')
  if (rest) yield rest
}

const parse = (s: string): { input: Record<string, any>; broken: boolean } => {
  if (!s.trim()) return { input: {}, broken: false }
  try {
    const v = JSON.parse(s)
    return v && typeof v === 'object' && !Array.isArray(v) ? { input: v, broken: false } : { input: {}, broken: true }
  } catch {
    return { input: {}, broken: true }
  }
}

async function failure(res: Response): Promise<Error> {
  let message = `HTTP ${res.status}`
  try {
    const j = await res.json()
    message = j?.error?.message ?? j?.message ?? message
  } catch {
    /* not JSON */
  }
  return Object.assign(new Error(message), { status: res.status })
}

// ---------- Anthropic ----------

function anthropicMessages(items: Item[]) {
  const out: { role: 'user' | 'assistant'; content: any }[] = []
  for (const it of items) {
    if (it.kind === 'user') out.push({ role: 'user', content: it.text })
    else if (it.kind === 'assistant')
      out.push({ role: 'assistant', content: [...(it.text ? [{ type: 'text', text: it.text }] : []), ...it.calls.map((c) => ({ type: 'tool_use', id: c.id, name: c.name, input: c.input }))] })
    else {
      const block = { type: 'tool_result', tool_use_id: it.id, content: it.output, ...(it.isError ? { is_error: true } : {}) }
      const last = out[out.length - 1]
      if (last?.role === 'user' && Array.isArray(last.content)) last.content.push(block)
      else out.push({ role: 'user', content: [block] })
    }
  }
  return out
}

async function anthropicTurn(f: Fetch, ep: Endpoint, system: string, items: Item[], tools: ToolDef[], onText: (s: string) => void, signal?: AbortSignal): Promise<Turn> {
  const res = await f('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', 'x-api-key': ep.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    body: JSON.stringify({
      model: ep.model,
      max_tokens: 16000,
      stream: true,
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      tools: tools.map((t, i) => (i === tools.length - 1 ? { ...t, cache_control: { type: 'ephemeral' } } : t)),
      messages: anthropicMessages(items),
    }),
  })
  if (!res.ok) throw await failure(res)
  let text = ''
  let cut = false
  const blocks = new Map<number, { id: string; name: string; json: string }>()
  for await (const data of events(res)) {
    const e = JSON.parse(data)
    if (e.type === 'content_block_start' && e.content_block?.type === 'tool_use') blocks.set(e.index, { id: e.content_block.id, name: e.content_block.name, json: '' })
    else if (e.type === 'content_block_delta') {
      if (e.delta?.type === 'text_delta') {
        text += e.delta.text
        onText(e.delta.text)
      } else if (e.delta?.type === 'input_json_delta') {
        const b = blocks.get(e.index)
        if (b) b.json += e.delta.partial_json
      }
    } else if (e.type === 'message_delta' && e.delta?.stop_reason === 'max_tokens') cut = true
    else if (e.type === 'error') throw new Error(e.error?.message ?? 'error')
  }
  return { text, cut, calls: [...blocks.values()].map((b) => ({ id: b.id, name: b.name, ...parse(b.json) })) }
}

// ---------- The OpenAI-style chat API (OpenAI, Gemini, DeepSeek, Mistral, xAI, Groq, OpenRouter, or an address of your own) ----------

// Where each service answers, and the name of its limit on the length of an answer (newer OpenAI models refuse `max_tokens`).
export const OPENAI_STYLE: Partial<Record<Provider, { url: string; limit: 'max_tokens' | 'max_completion_tokens' }>> = {
  openai: { url: 'https://api.openai.com/v1/chat/completions', limit: 'max_completion_tokens' },
  gemini: { url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', limit: 'max_tokens' },
  deepseek: { url: 'https://api.deepseek.com/chat/completions', limit: 'max_tokens' },
  mistral: { url: 'https://api.mistral.ai/v1/chat/completions', limit: 'max_tokens' },
  xai: { url: 'https://api.x.ai/v1/chat/completions', limit: 'max_tokens' },
  groq: { url: 'https://api.groq.com/openai/v1/chat/completions', limit: 'max_tokens' },
  openrouter: { url: 'https://openrouter.ai/api/v1/chat/completions', limit: 'max_tokens' },
}
const customUrl = (base: string) =>
  `${base
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/chat\/completions$/, '')}/chat/completions`

function openaiMessages(system: string, items: Item[]) {
  const out: any[] = [{ role: 'system', content: system }]
  for (const it of items) {
    if (it.kind === 'user') out.push({ role: 'user', content: it.text })
    else if (it.kind === 'assistant')
      out.push({
        role: 'assistant',
        content: it.text || null,
        ...(it.calls.length ? { tool_calls: it.calls.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: JSON.stringify(c.input) } })) } : {}),
      })
    else out.push({ role: 'tool', tool_call_id: it.id, content: it.output })
  }
  return out
}

async function openaiTurn(f: Fetch, ep: Endpoint, system: string, items: Item[], tools: ToolDef[], onText: (s: string) => void, signal?: AbortSignal): Promise<Turn> {
  const spec = OPENAI_STYLE[ep.provider]
  const url = spec?.url ?? (ep.baseUrl ? customUrl(ep.baseUrl) : '')
  if (!url) throw new Error('no address')
  const res = await f(url, {
    method: 'POST',
    signal,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${ep.key}` },
    body: JSON.stringify({
      model: ep.model,
      [spec?.limit ?? 'max_tokens']: 8192,
      stream: true,
      messages: openaiMessages(system, items),
      tools: tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } })),
    }),
  })
  if (!res.ok) throw await failure(res)
  let text = ''
  let cut = false
  const calls = new Map<number, { id: string; name: string; json: string }>()
  for await (const data of events(res)) {
    if (data === '[DONE]') break
    const e = JSON.parse(data)
    const choice = e.choices?.[0]
    const d = choice?.delta
    if (d?.content) {
      text += d.content
      onText(d.content)
    }
    for (const t of d?.tool_calls ?? []) {
      // Some services leave out `index`: a new call comes with an id, and the pieces of a call without one belong to the last call.
      const at: number = typeof t.index === 'number' ? t.index : t.id ? calls.size : Math.max(0, calls.size - 1)
      const c = calls.get(at) ?? { id: '', name: '', json: '' }
      if (t.id) c.id = t.id
      if (t.function?.name) c.name += t.function.name
      if (t.function?.arguments) c.json += t.function.arguments
      calls.set(at, c)
    }
    if (choice?.finish_reason === 'length') cut = true
  }
  return { text, cut, calls: [...calls.values()].map((c, i) => ({ id: c.id || `call_${i}`, name: c.name, ...parse(c.json) })) }
}

export const turn = (ep: Endpoint, system: string, items: Item[], tools: ToolDef[], onText: (s: string) => void, signal?: AbortSignal, f: Fetch = (...a) => fetch(...a)): Promise<Turn> =>
  (ep.provider === 'anthropic' ? anthropicTurn : openaiTurn)(f, ep, system, items, tools, onText, signal)

// Wire formats, for tests.
export const wire = { anthropicMessages, openaiMessages }
