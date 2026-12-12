import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { gitgraphModel } from './def'

export const gitgraphKind: DiagramKind = {
  ...gitgraphModel,
  Board: lazyBoard(() => import('./GitgraphBoard').then((m) => m.GitgraphBoard)),
}
