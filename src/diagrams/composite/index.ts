import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { compositeModel } from './def'

export const compositeKind: DiagramKind = {
  ...compositeModel,
  Board: lazyBoard(() => import('./CompositeBoard').then((m) => m.CompositeBoard)),
}
