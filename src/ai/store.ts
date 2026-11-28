import { tr } from '../i18n'

// The AI settings, in this browser only: which service, the key of each, and the model. The key is never sent anywhere but to that service.
export type Provider = 'anthropic' | 'openai' | 'gemini' | 'deepseek' | 'mistral' | 'xai' | 'groq' | 'openrouter' | 'custom'
export interface AiConfig {
  provider: Provider
  keys: Partial<Record<Provider, string>>
  models: Partial<Record<Provider, string>>
  // The address of the 'custom' service (an OpenAI-style API).
  urls?: Partial<Record<Provider, string>>
}

export const PROVIDERS: { id: Provider; label: string; keyHint: string; keyUrl: string; models: { id: string; label: string }[] }[] = [
  {
    id: 'anthropic',
    label: 'Claude (Anthropic)',
    keyHint: 'sk-ant-…',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    models: [
      { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
      { id: 'claude-opus-5-5', label: 'Claude Opus 5.5' },
      { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5' },
    ],
  },
  {
    id: 'openai',
    label: 'ChatGPT (OpenAI)',
    keyHint: 'sk-…',
    keyUrl: 'https://platform.openai.com/api-keys',
    models: [
      { id: 'gpt-5', label: 'GPT-5' },
      { id: 'gpt-5-mini', label: 'GPT-5 mini' },
      { id: 'gpt-4.1', label: 'GPT-4.1' },
    ],
  },
  {
    id: 'gemini',
    label: 'Gemini (Google)',
    keyHint: 'AIza…',
    keyUrl: 'https://aistudio.google.com/apikey',
    models: [
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro' },
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' },
    ],
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    keyHint: 'sk-…',
    keyUrl: 'https://platform.deepseek.com/api_keys',
    models: [{ id: 'deepseek-chat', label: 'DeepSeek Chat' }],
  },
  {
    id: 'mistral',
    label: 'Mistral',
    keyHint: '',
    keyUrl: 'https://console.mistral.ai/api-keys',
    models: [
      { id: 'mistral-large-latest', label: 'Mistral Large' },
      { id: 'mistral-small-latest', label: 'Mistral Small' },
    ],
  },
  {
    id: 'xai',
    label: 'Grok (xAI)',
    keyHint: 'xai-…',
    keyUrl: 'https://console.x.ai',
    models: [{ id: 'grok-4', label: 'Grok 4' }],
  },
  {
    id: 'groq',
    label: 'Groq',
    keyHint: 'gsk_…',
    keyUrl: 'https://console.groq.com/keys',
    models: [
      { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B' },
      { id: 'openai/gpt-oss-120b', label: 'GPT-OSS 120B' },
    ],
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    keyHint: 'sk-or-…',
    keyUrl: 'https://openrouter.ai/keys',
    models: [
      { id: 'openai/gpt-5', label: 'openai/gpt-5' },
      { id: 'google/gemini-2.5-pro', label: 'google/gemini-2.5-pro' },
      { id: 'anthropic/claude-sonnet-4.5', label: 'anthropic/claude-sonnet-4.5' },
    ],
  },
  {
    id: 'custom',
    label: tr('OpenAI互換(アドレスを指定)'),
    keyHint: 'sk-…',
    keyUrl: '',
    models: [],
  },
]

const KEY = 'webuml:ai'
const EVENT = 'webuml-ai'
export const EMPTY: AiConfig = { provider: 'anthropic', keys: {}, models: {} }

export function getAi(): AiConfig {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (v && PROVIDERS.some((p) => p.id === v.provider)) return { provider: v.provider, keys: v.keys ?? {}, models: v.models ?? {}, urls: v.urls ?? {} }
  } catch {
    /* unavailable */
  }
  return EMPTY
}
export function setAi(c: AiConfig) {
  try {
    localStorage.setItem(KEY, JSON.stringify(c))
  } catch {
    /* storage unavailable */
  }
  window.dispatchEvent(new Event(EVENT))
}
export const onAiChange = (fn: () => void) => {
  window.addEventListener(EVENT, fn)
  return () => window.removeEventListener(EVENT, fn)
}
export const modelOf = (c: AiConfig) => c.models[c.provider] || PROVIDERS.find((p) => p.id === c.provider)!.models[0]?.id || ''
export const urlOf = (c: AiConfig) => (c.urls?.[c.provider] ?? '').trim()
// Ready to talk: a key, and for the service of your own choice its address and a model name.
export const usable = (c: AiConfig) => !!keyOf(c) && (c.provider !== 'custom' || (!!urlOf(c) && !!modelOf(c)))
export const keyOf = (c: AiConfig) => (c.keys[c.provider] ?? '').trim()
