import { tr } from '../i18n'
import type { Diagram, DiagramGroup, DiagramType } from '../types'
import { packageKind } from './package'
import { objectKind } from './object'
import { compositeKind } from './composite'
import { profileKind } from './profile'
import { communicationKind } from './communication'
import { overviewKind } from './overview'
import { timingKind } from './timing'
import { flowchartKind } from './flowchart'
import { screenflowKind } from './screenflow'
import { gitbranchKind } from './gitbranch'
import { gitgraphKind } from './gitgraph'
import { wireframeKind } from './wireframe'
import { tasklistKind } from './tasklist'
import { networkKind } from './network'
import { sysmlActionKind, sysmlInterconnectKind, sysmlRequirementKind, sysmlStateKind, sysmlStructureKind } from './sysml'
import { bddKind, ibdKind, parametricKind, requirementKind } from './sysml1'
import { activityKind } from './activity'
import { classKind } from './class'
import { componentKind } from './component'
import { deploymentKind } from './deployment'
import { erKind } from './er'
import type { DiagramKind } from './types'
import { sequenceKind } from './sequence'
import { stateKind } from './state'
import { mindmapKind } from './mindmap'
import { usecaseKind } from './usecase'
import { TidyHeader } from './TidyHeader'
import { TIDIERS } from './tidyKinds'

// Order here is the order of the "new diagram" menu. Adding a kind = one module + one line.
// The kinds whose boxes can be put in order get the header's tidy button (the list is ./tidyKinds).
const TIDY = new Set(Object.keys(TIDIERS))
const RAW_KINDS: DiagramKind[] = [erKind, classKind, objectKind, packageKind, componentKind, compositeKind, deploymentKind, profileKind, usecaseKind, activityKind, stateKind, sequenceKind, communicationKind, overviewKind, timingKind, requirementKind, bddKind, ibdKind, parametricKind, sysmlRequirementKind, sysmlStructureKind, sysmlInterconnectKind, sysmlActionKind, sysmlStateKind, flowchartKind, screenflowKind, wireframeKind, gitbranchKind, gitgraphKind, networkKind, mindmapKind, tasklistKind]
export const KIND_LIST: DiagramKind[] = RAW_KINDS.map((k) => (TIDY.has(k.type) && !k.HeaderTools ? { ...k, HeaderTools: TidyHeader } : k))
export const KINDS = Object.fromEntries(KIND_LIST.map((k) => [k.type, k])) as Record<DiagramType, DiagramKind>
export const kindOf = (d: Pick<Diagram, 'type'>) => KINDS[d.type]

// The new-diagram panel (the tabs run in this order): families of notations (a new one, say SysML, is one more entry), each with the headings of its kinds.
// `shared`: kinds of another family that serve here as they are (SysML v1 takes these diagrams over from UML).
const FAMILIES: { id: string; label: string; groups: { id: DiagramGroup | 'sysml1-behavior'; label: string; shared?: DiagramType[] }[] }[] = [
  {
    id: 'design',
    label: tr('業務・設計'),
    groups: [
      { id: 'data', label: tr('データ') },
      { id: 'flow', label: tr('流れ') },
      { id: 'system', label: tr('システム') },
      { id: 'other', label: tr('発想') },
      { id: 'task', label: tr('タスク') },
    ],
  },
  {
    id: 'uml',
    label: 'UML',
    groups: [
      { id: 'structure', label: tr('構造') },
      { id: 'behavior', label: tr('振る舞い') },
      { id: 'interaction', label: tr('相互作用') },
    ],
  },
  {
    id: 'sysml1',
    label: 'SysML v1',
    groups: [
      { id: 'sysml1-requirement', label: tr('要求') },
      { id: 'sysml1-structure', label: tr('構造'), shared: ['package'] },
      { id: 'sysml1-behavior', label: tr('振る舞い'), shared: ['activity', 'sequence', 'state', 'usecase'] },
    ],
  },
  {
    id: 'sysml',
    label: 'SysML v2',
    groups: [
      { id: 'sysml-requirement', label: tr('要求') },
      { id: 'sysml-structure', label: tr('構造') },
      { id: 'sysml-behavior', label: tr('振る舞い') },
    ],
  },
]
export const KIND_FAMILIES = FAMILIES.map((f) => ({
  ...f,
  groups: f.groups.map((g) => ({ ...g, kinds: [...KIND_LIST.filter((k) => k.group === g.id), ...(g.shared ?? []).map((t) => KINDS[t])] })).filter((g) => g.kinds.length),
})).filter((f) => f.groups.length)
