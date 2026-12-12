import type { ComponentDiagram, CompKind, CompLink, CompLinkType, CompNode } from '../../types'
import { lookOf } from '../../board/linePath'
import { tr } from '../../i18n'
import { uid } from '../../util'
import { normalizeNotes } from '../../board/noteData'

// The usual size of a box with no size of its own.
export const NODE_SIZE = { width: 160, height: 56 }

// The component diagram's data: components (which may hold others) and interfaces, and the links between them.

export const newComponentDiagram = (name: string): ComponentDiagram => ({ id: uid(), type: 'component', name, components: [], links: [], notes: [] })

export const KIND_NAME = (k: CompKind) => ({ component: tr('コンポーネント'), interface: tr('インターフェース') })[k]
export const LINK_NAME = (t: CompLinkType) => ({ provides: tr('提供'), requires: tr('要求'), dependency: tr('依存') })[t]

export const newCompNode = (n: number, kind: CompKind, x: number, y: number): CompNode => ({
  id: uid(),
  detail: '',
  kind,
  name: kind === 'interface' ? tr('インターフェース{n}', { n }) : tr('コンポーネント{n}', { n }),
  stereotype: '',
  w: 0,
  h: 0,
  x,
  y,
})

export const newCompLink = (from: string, to: string, type: CompLinkType = 'dependency'): CompLink => ({ id: uid(), detail: '', from, to, type, label: '' })

const KINDS: CompKind[] = ['component', 'interface']
const LINKS: CompLinkType[] = ['provides', 'requires', 'dependency']

// Fills in what a stored component diagram lacks (older or hand-written files).
export const normalizeComponentDiagram = (raw: Record<string, any>, base: { id: string; name: string }): ComponentDiagram => ({
  ...base,
  type: 'component',
  components: (raw.components ?? []).map((c: Partial<CompNode>): CompNode => ({
    id: c.id ?? uid(),
    detail: c.detail ?? '',
    kind: KINDS.includes(c.kind as CompKind) ? (c.kind as CompKind) : 'component',
    name: c.name ?? '',
    stereotype: c.stereotype ?? '',
    w: c.w ?? 0,
    h: c.h ?? 0,
    x: c.x ?? 0,
    y: c.y ?? 0,
  })),
  links: (raw.links ?? []).map((l: Partial<CompLink>): CompLink => ({
    id: l.id ?? uid(),
    detail: l.detail ?? '',
    from: l.from ?? '',
    to: l.to ?? '',
    type: LINKS.includes(l.type as CompLinkType) ? (l.type as CompLinkType) : 'dependency',
    label: l.label ?? '',
    ...lookOf(l),
  })),
  notes: normalizeNotes(raw.notes),
})
