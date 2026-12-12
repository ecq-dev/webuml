import type { DeployKind, DeployLink, DeployLinkType, DeployNode, DeploymentDiagram } from '../../types'
import { lookOf } from '../../board/linePath'
import { tr } from '../../i18n'
import { uid } from '../../util'
import { normalizeNotes } from '../../board/noteData'

// The usual size of a box with no size of its own.
export const NODE_SIZE = { width: 180, height: 60 }

// The deployment diagram's data: nodes (with the artifacts deployed on them) and the links between them.

export const newDeploymentDiagram = (name: string): DeploymentDiagram => ({ id: uid(), type: 'deployment', name, nodes: [], links: [], notes: [] })

export const KIND_NAME = (k: DeployKind) => ({ node: tr('ノード'), device: tr('デバイス'), environment: tr('実行環境'), database: tr('データベース'), component: tr('コンポーネント') })[k]
export const LINK_NAME = (t: DeployLinkType) => ({ communication: tr('通信'), dependency: tr('依存') })[t]

// The stereotype a kind carries by itself (the user's own is added to it).
export const kindStereotype = (k: DeployKind) => ({ node: '', device: 'device', environment: 'execution environment', database: 'database', component: '' })[k]

export const newDeployNode = (n: number, kind: DeployKind, x: number, y: number): DeployNode => ({
  id: uid(),
  detail: '',
  kind,
  name: kind === 'database' ? tr('DB{n}', { n }) : kind === 'component' ? tr('コンポーネント{n}', { n }) : tr('ノード{n}', { n }),
  stereotype: '',
  attributes: '',
  artifacts: '',
  w: 0,
  h: 0,
  x,
  y,
})

export const newDeployLink = (from: string, to: string, type: DeployLinkType = 'communication'): DeployLink => ({ id: uid(), detail: '', from, to, type, label: '' })

// The non-empty lines of an attributes / artifacts text.
export const artifactLines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)

const KINDS: DeployKind[] = ['node', 'device', 'environment', 'database', 'component']

// Fills in what a stored deployment diagram lacks (older or hand-written files).
export const normalizeDeploymentDiagram = (raw: Record<string, any>, base: { id: string; name: string }): DeploymentDiagram => ({
  ...base,
  type: 'deployment',
  nodes: (raw.nodes ?? []).map((n: Partial<DeployNode>): DeployNode => ({
    id: n.id ?? uid(),
    detail: n.detail ?? '',
    kind: KINDS.includes(n.kind as DeployKind) ? (n.kind as DeployKind) : 'node',
    name: n.name ?? '',
    stereotype: n.stereotype ?? '',
    attributes: n.attributes ?? '',
    artifacts: n.artifacts ?? '',
    w: n.w ?? 0,
    h: n.h ?? 0,
    x: n.x ?? 0,
    y: n.y ?? 0,
  })),
  links: (raw.links ?? []).map((l: Partial<DeployLink>): DeployLink => ({
    id: l.id ?? uid(),
    detail: l.detail ?? '',
    from: l.from ?? '',
    to: l.to ?? '',
    type: l.type === 'dependency' ? 'dependency' : 'communication',
    label: l.label ?? '',
    ...lookOf(l),
  })),
  notes: normalizeNotes(raw.notes),
})
