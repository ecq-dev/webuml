import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { deploymentModel } from './def'
import { TidyHeader } from '../TidyHeader'

// The deployment diagram: its data (./def.ts) plus its screens.
export const deploymentKind: DiagramKind = {
  ...deploymentModel,
  Board: lazyBoard(() => import('./DeploymentBoard').then((m) => m.DeploymentBoard)),
  HeaderTools: TidyHeader,
}
