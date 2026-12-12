import type { ClassBox, ClassDiagram, ClassKind, ClassPackage, ClassRelation } from '../../types'
import { lookOf } from '../../board/linePath'
import { tr } from '../../i18n'
import { uid } from '../../util'
import { normalizeNotes } from '../../board/noteData'

// The class diagram's data: classes (with their members as UML text) and the relations between them.

export const newClassDiagram = (name: string): ClassDiagram => ({ id: uid(), type: 'class', name, classes: [], relations: [], packages: [], show: 'all', notes: [] })

export const KIND_NAME = (k: ClassKind) => ({ class: tr('クラス'), abstract: tr('抽象クラス'), interface: tr('インターフェース'), enum: tr('列挙型') })[k]

export const newClassBox = (n: number, kind: ClassKind, x: number, y: number): ClassBox => ({
  id: uid(),
  detail: '',
  name: kind === 'interface' ? tr('インターフェース{n}', { n }) : kind === 'enum' ? tr('列挙型{n}', { n }) : tr('クラス{n}', { n }),
  kind,
  stereotype: '',
  attributes: '',
  operations: '',
  memberIds: { attributes: [], operations: [] },
  typeParams: '',
  fold: false,
  x,
  y,
})

const PKG_W = 360
const PKG_H = 260
export const newPackage = (existing: ClassPackage[], at: { x: number; y: number }): ClassPackage => ({
  id: uid(),
  detail: '',
  name: tr('パッケージ{n}', { n: existing.length + 1 }),
  x: at.x,
  y: at.y,
  w: PKG_W,
  h: PKG_H,
})

// The package a class lies in: the smallest one that holds its centre.
export const packageOf = (packages: ClassPackage[], n: { x: number; y: number }, size: { width: number; height: number }) => {
  const cx = n.x + size.width / 2
  const cy = n.y + size.height / 2
  return packages.filter((p) => cx >= p.x && cx <= p.x + p.w && cy >= p.y && cy <= p.y + p.h).sort((a, b) => a.w * a.h - b.w * b.h)[0]
}

// A multiplicity is a number, `*`, or a range of them (`0..1`, `1..*`); several may be joined by commas (`1, 3..5`).
const ONE = '(\\d+|\\*)(\\.\\.(\\d+|\\*))?'
const MULT = new RegExp(`^${ONE}(\\s*,\\s*${ONE})*$`)
export function multProblem(text: string): boolean {
  const t = text.trim()
  if (!t) return false
  if (!MULT.test(t)) return true
  return t.split(',').some((part) => {
    const [lo, hi] = part.trim().split('..')
    return hi !== undefined && lo !== '*' && hi !== '*' && Number(lo) > Number(hi)
  })
}

export const newRelation = (from: string, to: string, type: ClassRelation['type'] = 'association'): ClassRelation => ({
  id: uid(),
  detail: '',
  from,
  to,
  type,
  label: '',
  fromMult: '',
  toMult: '',
  fromRole: '',
  toRole: '',
  via: '',
  bend: null,
})

// The non-empty lines of a members text.
export const memberLines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)

// One id for each member line: the ones given are kept (the rest are made), so that colours and the like stay with their member.
export const alignIds = (text: string, ids: unknown): string[] => {
  const given = Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string' && x !== '') : []
  return memberLines(text).map((_, i) => given[i] ?? uid())
}

const KINDS: ClassKind[] = ['class', 'abstract', 'interface', 'enum']
const RELS = ['association', 'directed', 'inheritance', 'realization', 'dependency', 'aggregation', 'composition']

// Fills in what a stored class diagram lacks (older or hand-written files).
export const normalizeClassDiagram = (raw: Record<string, any>, base: { id: string; name: string }): ClassDiagram => ({
  ...base,
  type: 'class',
  classes: (raw.classes ?? []).map((c: Partial<ClassBox>): ClassBox => ({
    id: c.id ?? uid(),
    detail: c.detail ?? '',
    name: c.name ?? '',
    kind: KINDS.includes(c.kind as ClassKind) ? (c.kind as ClassKind) : 'class',
    stereotype: c.stereotype ?? '',
    attributes: c.attributes ?? '',
    operations: c.operations ?? '',
    memberIds: {
      attributes: alignIds(c.attributes ?? '', c.memberIds?.attributes),
      operations: alignIds(c.operations ?? '', c.memberIds?.operations),
    },
    typeParams: c.typeParams ?? '',
    fold: c.fold === true,
    x: c.x ?? 0,
    y: c.y ?? 0,
  })),
  relations: (raw.relations ?? []).map((r: Partial<ClassRelation>): ClassRelation => ({
    id: r.id ?? uid(),
    detail: r.detail ?? '',
    from: r.from ?? '',
    to: r.to ?? '',
    type: RELS.includes(r.type as string) ? (r.type as ClassRelation['type']) : 'association',
    label: r.label ?? '',
    fromMult: r.fromMult ?? '',
    toMult: r.toMult ?? '',
    fromRole: r.fromRole ?? '',
    toRole: r.toRole ?? '',
    via: r.via ?? '',
    bend: r.bend && typeof r.bend.x === 'number' && typeof r.bend.y === 'number' ? { x: r.bend.x, y: r.bend.y } : null,
    ...lookOf(r),
  })),
  packages: (raw.packages ?? []).map((p: Partial<ClassPackage>): ClassPackage => ({
    id: p.id ?? uid(),
    detail: p.detail ?? '',
    name: p.name ?? '',
    x: p.x ?? 0,
    y: p.y ?? 0,
    w: p.w ?? PKG_W,
    h: p.h ?? PKG_H,
  })),
  show: raw.show === 'attrs' || raw.show === 'name' ? raw.show : 'all',
  notes: normalizeNotes(raw.notes),
})
