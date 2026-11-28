import type { Actor, Boundary, Project, UcDiagram, UcLink, UcPlacement, UseCase } from '../../types'
import { tr } from '../../i18n'
import { uid } from '../../util'
import { normalizeNotes } from '../../board/noteData'

// The use case diagram's data: actors, use cases and their definitions.

export const newUcDiagram = (name: string): UcDiagram => ({ id: uid(), type: 'usecase', name, ucPlacements: [], ucLinks: [], boundaries: [], notes: [] })

// The id of a placement's node (lines and memos point at it).
export const placementId = (pl: UcPlacement) => pl.id ?? pl.refId

export const newActor = (n: number): Actor => ({ id: uid(), detail: '', name: tr('アクター{n}', { n }), kind: 'person' })

export const nextUcCode = (list: UseCase[]) => {
  const max = list.reduce((m, u) => Math.max(m, Number(/^UC-(\d+)$/.exec(u.code)?.[1] ?? 0)), 0)
  return `UC-${String(max + 1).padStart(3, '0')}`
}

export const newUseCase = (list: UseCase[]): UseCase => ({
  id: uid(),
  code: nextUcCode(list),
  name: tr('ユースケース{n}', { n: list.length + 1 }),
  summary: '',
  primaryActorId: null,
  secondaryActorIds: [],
  preconditions: '',
  postconditions: '',
  basicFlow: '',
  alternativeFlows: '',
  exceptionFlows: '',
  relatedIds: [],
  remarks: '',
})

// Fills in what a stored use case diagram lacks (older files).
export const normalizeUcDiagram = (raw: Record<string, any>, base: { id: string; name: string }): UcDiagram => ({
  ...base,
  type: 'usecase',
  ucPlacements: raw.ucPlacements ?? [],
  ucLinks: (raw.ucLinks ?? []).map((l: Partial<UcLink>) => ({ ...l, detail: l.detail ?? '' })),
  boundaries: (raw.boundaries ?? []).map((b: Partial<Boundary>) => ({ ...b, detail: b.detail ?? '' })),
  notes: normalizeNotes(raw.notes),
})

// Actors and use cases belong to the whole project.
export const normalizeUcProject = (p: Project): Project => ({
  ...p,
  actors: (p.actors ?? []).map((a) => ({ ...a, detail: a.detail ?? '' })),
  useCases: (p.useCases ?? []).map((u) => ({ ...newUseCase([]), ...u })),
})
