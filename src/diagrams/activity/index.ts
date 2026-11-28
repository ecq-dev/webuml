import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { activityModel } from './def'

// The activity diagram: its data (./def.ts) plus its screens.
export const activityKind: DiagramKind = {
  ...activityModel,
  Board: lazyBoard(() => import('./ActivityBoard').then((m) => m.ActivityBoard)),
}
