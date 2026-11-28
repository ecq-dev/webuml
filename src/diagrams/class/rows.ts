import { uid } from '../../util'
import type { ClassBox } from '../../types'
import { memberLines } from './model'

// A class's attributes (or operations) are one text, a member to a line; each member also has an id (`memberIds`), so that it can be chosen,
// coloured, moved and copied on its own. These work on the members of one class.
export type MemberKind = 'attributes' | 'operations'
export type Member = { id: string; text: string }

export const membersOf = (c: ClassBox, kind: MemberKind): Member[] => memberLines(c[kind]).map((text, i) => ({ id: c.memberIds?.[kind]?.[i] ?? `${c.id}:${kind}:${i}`, text }))

export const withMembers = (c: ClassBox, kind: MemberKind, list: Member[]): ClassBox => ({
  ...c,
  [kind]: list.map((m) => m.text).join('\n'),
  memberIds: { ...c.memberIds, [kind]: list.map((m) => m.id) },
})

const at = (list: Member[], id: string) => list.findIndex((m) => m.id === id)

// Replaces a member's text (an empty text removes it).
export function setMember(list: Member[], id: string, text: string): Member[] {
  const i = at(list, id)
  if (i < 0) return list
  const t = text.trim()
  return t ? list.map((m) => (m.id === id ? { ...m, text: t } : m)) : list.filter((m) => m.id !== id)
}

// A new member (with an id of its own) after `id`, or at the end when `id` is not in the list.
export function insertAfter(list: Member[], id: string | null, text: string): { list: Member[]; made: Member } {
  const made = { id: uid(), text: text.trim() }
  const i = id ? at(list, id) : -1
  const out = [...list]
  out.splice(i < 0 ? out.length : i + 1, 0, made)
  return { list: out, made }
}

export const copyMember = (list: Member[], id: string) => insertAfter(list, id, list[at(list, id)]?.text ?? '')

export function moveMember(list: Member[], id: string, delta: -1 | 1): Member[] {
  const i = at(list, id)
  const j = i + delta
  if (i < 0 || j < 0 || j >= list.length) return list
  const out = [...list]
  ;[out[i], out[j]] = [out[j], out[i]]
  return out
}

// Puts `id` where `target` is (dragging a member onto another).
export function dropMember(list: Member[], id: string, target: string): Member[] {
  const i = at(list, id)
  const j = at(list, target)
  if (i < 0 || j < 0 || i === j) return list
  const out = [...list]
  const [m] = out.splice(i, 1)
  out.splice(j, 0, m)
  return out
}

export const removeMember = (list: Member[], id: string) => list.filter((m) => m.id !== id)

// After a class was changed some other way (its text edited in the panel): the members that stayed keep their ids.
// A line that is still there keeps its id; a line changed in place keeps the id of that place; the rest are new.
export function reconcileIds(oldText: string, oldIds: string[], newText: string): string[] {
  const before = memberLines(oldText)
  const after = memberLines(newText)
  const used = new Set<number>()
  const out: (string | null)[] = after.map((line) => {
    const same = before.findIndex((b, k) => b === line && !used.has(k))
    if (same >= 0) {
      used.add(same)
      return oldIds[same] ?? null
    }
    return null
  })
  return out.map((id, i) => id ?? (before.length === after.length && !used.has(i) && oldIds[i] ? (used.add(i), oldIds[i]) : uid()))
}

export const VIS = ['+', '-', '#', '~'] as const

// Splits a member line into its visibility mark, its tags and the rest.
export const splitMember = (line: string) => {
  const t = line.trim()
  const vis = VIS.find((v) => t.startsWith(v)) ?? ''
  const rest = t.slice(vis.length).trim()
  const tags = [...rest.matchAll(/\{(static|abstract)\}/g)].map((m) => m[1])
  return { vis, tags, body: rest.replace(/\{(static|abstract)\}/g, '').trim() }
}
export const joinMember = (m: { vis: string; tags: string[]; body: string }) => [m.vis, ...m.tags.map((t) => `{${t}}`), m.body].filter(Boolean).join(' ')
