import { tr } from '../../i18n'
import type { Actor, UseCase } from '../../types'

// The definition of a use case as Markdown, for the detailed design pane: one `##` section per item of the definition.
// Writing it fills the use case's fields (the diagram, the export and the AI keep working on the fields).

type Text = 'summary' | 'preconditions' | 'postconditions' | 'basicFlow' | 'alternativeFlows' | 'exceptionFlows' | 'remarks'
type Part = Text | 'primary' | 'secondary' | 'related'

// The sections in order; `ja` is the title as it is stored in the language files, so that a text written in another language still reads.
const SECTIONS: { part: Part; ja: string; hint?: string }[] = [
  { part: 'summary', ja: '概要' },
  { part: 'primary', ja: '主アクター' },
  { part: 'secondary', ja: '副アクター' },
  { part: 'preconditions', ja: '事前条件' },
  { part: 'postconditions', ja: '事後条件' },
  { part: 'basicFlow', ja: '基本フロー(正常系)', hint: '1. 利用者が〜を入力する\n2. システムが〜を検証する\n3. システムが〜を登録する' },
  { part: 'alternativeFlows', ja: '代替フロー', hint: '2a. 〜が未入力の場合: 〜を促し、2に戻る' },
  { part: 'exceptionFlows', ja: '例外フロー', hint: '2e. 〜が不正な場合: エラーを表示し、ユースケースを終了する' },
  { part: 'related', ja: '関連UC' },
  { part: 'remarks', ja: '備考' },
]

const comment = (s: string) => `<!-- ${s.split('\n').join(' / ')} -->`
const isComment = (l: string) => /^\s*<!--.*-->\s*$/.test(l)

const nameOf = (a: Actor | undefined) => a?.name ?? ''

export function ucToMarkdown(uc: UseCase, actors: Actor[], useCases: UseCase[]): string {
  const actor = (id: string | null) => nameOf(actors.find((a) => a.id === id))
  const body = (part: Part): string => {
    switch (part) {
      case 'primary':
        return actor(uc.primaryActorId)
      case 'secondary':
        return uc.secondaryActorIds
          .map((id) => actor(id))
          .filter(Boolean)
          .map((n) => `- ${n}`)
          .join('\n')
      case 'related':
        return uc.relatedIds
          .flatMap((id) => useCases.find((u) => u.id === id) ?? [])
          .map((u) => `- ${u.code} ${u.name}`.trim())
          .join('\n')
      default:
        return uc[part].trim()
    }
  }
  return SECTIONS.map((s) => {
    const text = body(s.part)
    return `## ${tr(s.ja)}\n${text || (s.hint ? comment(tr(s.hint)) : '')}\n`
  }).join('\n')
}

const strip = (l: string) =>
  l
    .replace(/^\s*[-*・]\s*/, '')
    .replace(/\s*«.*»\s*$/, '')
    .trim()

// The fields a text sets; names that match no actor or use case are listed in `unknown`.
export function applyUcMarkdown(md: string, actors: Actor[], useCases: UseCase[], selfId: string): { patch: Partial<UseCase>; unknown: string[] } {
  const titles = new Map<string, Part>()
  for (const s of SECTIONS) {
    titles.set(s.ja, s.part)
    titles.set(tr(s.ja), s.part)
  }
  const got = new Map<Part, string[]>()
  let at: Part | null = null
  for (const line of md.split('\n')) {
    const m = /^##\s+(.*?)\s*$/.exec(line)
    if (m) {
      at = titles.get(m[1]) ?? null
      if (at && !got.has(at)) got.set(at, [])
      continue
    }
    if (at && !isComment(line)) got.get(at)!.push(line)
  }
  const text = (p: Part) => (got.get(p) ?? []).join('\n').trim()
  const unknown: string[] = []
  const actorId = (n: string) => {
    const a = actors.find((x) => x.name === n)
    if (!a) unknown.push(n)
    return a?.id
  }
  const patch: Partial<UseCase> = {}
  for (const s of SECTIONS) {
    if (!got.has(s.part)) continue
    if (s.part === 'primary') patch.primaryActorId = (text('primary') && actorId(strip(text('primary').split('\n')[0]))) || null
    else if (s.part === 'secondary')
      patch.secondaryActorIds = text('secondary')
        .split(/\n|、|,/)
        .map(strip)
        .filter(Boolean)
        .flatMap((n) => actorId(n) ?? [])
    else if (s.part === 'related')
      patch.relatedIds = text('related')
        .split('\n')
        .map(strip)
        .filter(Boolean)
        .flatMap((l) => {
          const u = useCases.find((x) => x.id !== selfId && (x.code === l.split(/\s+/)[0] || `${x.code} ${x.name}`.trim() === l || x.name === l))
          if (!u) unknown.push(l)
          return u?.id ?? []
        })
    else patch[s.part] = text(s.part)
  }
  if (patch.primaryActorId && patch.secondaryActorIds) patch.secondaryActorIds = patch.secondaryActorIds.filter((id) => id !== patch.primaryActorId)
  return { patch, unknown }
}
