import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { stateModel } from './def'

// The state machine diagram: its data (./def.ts) plus its screens.
export const stateKind: DiagramKind = {
  ...stateModel,
  Board: lazyBoard(() => import('./StateBoard').then((m) => m.StateBoard)),
}
