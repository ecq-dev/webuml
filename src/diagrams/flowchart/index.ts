import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { flowchartModel } from './def'

export const flowchartKind: DiagramKind = {
  ...flowchartModel,
  Board: lazyBoard(() => import('./FlowchartBoard').then((m) => m.FlowchartBoard)),
}
