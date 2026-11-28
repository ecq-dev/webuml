import { newDeployLink, newDeployNode } from '../diagrams/deployment/model'
import { deploymentKit, tidyDeployment } from '../diagrams/tidy'
import type { DeployKind, DeployLinkType, DeploymentDiagram, DeployNode, Project } from '../types'
import { nestedApply, type ApplyKit } from './nested'
import type { UmlResult } from './uml'

// Writing a deployment diagram (see ./nested.ts): nodes with what is on them, which node holds which, and the links.
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const lines = (v: unknown) => (Array.isArray(v) ? v.map(str).filter(Boolean).join('\n') : str(v))
const KINDS: DeployKind[] = ['node', 'device', 'environment', 'database', 'component']
export const LINK_TYPES: DeployLinkType[] = ['communication', 'dependency']

const kit: ApplyKit<DeployNode, ReturnType<typeof newDeployLink>, DeploymentDiagram> = {
  nodesKey: 'nodes',
  linksKey: 'links',
  kinds: KINDS,
  linkTypes: LINK_TYPES,
  linkDefault: 'communication',
  canHold: () => true,
  make: (n, kind) => newDeployNode(n, (kind as DeployKind) ?? 'node', 0, 0),
  patch: (cur, n) => ({
    ...cur,
    ...(n.stereotype !== undefined ? { stereotype: str(n.stereotype) } : {}),
    ...(n.attributes !== undefined ? { attributes: lines(n.attributes) } : {}),
    ...(n.artifacts !== undefined ? { artifacts: lines(n.artifacts) } : {}),
    ...(n.note !== undefined ? { detail: str(n.note) } : {}),
  }),
  makeLine: (from, to, type) => newDeployLink(from, to, type as DeployLinkType),
  tidy: (d, parents) => tidyDeployment(d, parents),
  parentOf: (d, n) => deploymentKit.parentOf(d, n),
}

export const deploymentApply = (p: Project, d: DeploymentDiagram, input: Record<string, any>): UmlResult => nestedApply(p, d, input, kit)
