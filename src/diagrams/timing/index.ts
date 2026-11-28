import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { timingModel } from './def'

// The timing diagram: its data (./def.ts) plus its screens.
export const timingKind: DiagramKind = {
  ...timingModel,
  Board: lazyBoard(() => import('./TimingBoard').then((m) => m.TimingBoard)),
}
