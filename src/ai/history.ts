import { openDB } from 'idb'
import { tr } from '../i18n'
import { MAX_RULES } from '../project'
import type { Item } from './providers'

// The chats of each project, kept in this browser only (their own IndexedDB, apart from the projects). The design rules are not here: they are part of the project (`Project.rules`).
export interface Chat {
  id: string
  projectId: string
  title: string
  items: Item[]
  updatedAt: number
}

// How many chats a project keeps (the oldest go first).
export const MAX_CHATS = 20

const dbp = (() => {
  try {
    return openDB('webuml-ai', 1, {
      upgrade(d) {
        d.createObjectStore('chats', { keyPath: 'id' }).createIndex('project', 'projectId')
      },
    })
  } catch {
    return null
  }
})()
const db = async () => {
  try {
    return (await dbp) ?? null
  } catch {
    return null
  }
}

// The title of a chat: the first line of what the person first said.
export const titleOf = (items: Item[]) => {
  const first = items.find((i) => i.kind === 'user')
  const line = first && first.kind === 'user' ? first.text.trim().split(/\r?\n/)[0].slice(0, 40) : ''
  return line || tr('新しい会話')
}

// A chat cut off between a call and its result cannot be sent again: the calls with no result are dropped, and the chat ends on what is complete.
export const repairItems = (items: Item[]): Item[] => {
  const out: Item[] = []
  for (let i = 0; i < items.length; i++) {
    const it = items[i]
    if (it.kind === 'assistant' && it.calls.length) {
      const results = new Set<string>()
      for (let j = i + 1; j < items.length && items[j].kind === 'tool'; j++) results.add((items[j] as { id: string }).id)
      if (!it.calls.every((c) => results.has(c.id))) break
    }
    out.push(it)
  }
  while (out.length && out[out.length - 1].kind === 'user') out.pop()
  return out
}

export const listChats = async (projectId: string): Promise<Chat[]> => {
  try {
    const d = await db()
    if (!d) return []
    const all = (await d.getAllFromIndex('chats', 'project', projectId)) as Chat[]
    return all.map((c) => ({ ...c, items: repairItems(c.items ?? []) })).sort((a, b) => b.updatedAt - a.updatedAt)
  } catch {
    return []
  }
}
export const saveChat = async (chat: Chat) => {
  try {
    const d = await db()
    if (!d) return
    await d.put('chats', chat)
    const all = ((await d.getAllFromIndex('chats', 'project', chat.projectId)) as Chat[]).sort((a, b) => b.updatedAt - a.updatedAt)
    for (const old of all.slice(MAX_CHATS)) await d.delete('chats', old.id)
  } catch {
    /* the chat just is not kept */
  }
}
export const deleteChat = async (id: string) => {
  try {
    await (await db())?.delete('chats', id)
  } catch {
    /* nothing to remove */
  }
}
export const deleteChatsOf = async (projectId: string) => {
  try {
    const d = await db()
    if (!d) return
    for (const c of (await d.getAllFromIndex('chats', 'project', projectId)) as Chat[]) await d.delete('chats', c.id)
  } catch {
    /* nothing to remove */
  }
}

// The part of the system prompt that carries the project's design rules (empty when there are none). They are the people's instructions for how to design.
export const rulesPrompt = (rules: string | undefined) => (rules?.trim() ? ['', "The project's own design rules. Follow them when you design, and say so when a request goes against them.", rules.trim().slice(0, MAX_RULES)].join('\n') : '')
