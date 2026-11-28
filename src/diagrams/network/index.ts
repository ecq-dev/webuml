import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { networkModel } from './def'

export const networkKind: DiagramKind = {
  ...networkModel,
  Board: lazyBoard(() => import('./NetworkBoard').then((m) => m.NetworkBoard)),
}
