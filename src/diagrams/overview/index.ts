import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { overviewModel } from './def'

export const overviewKind: DiagramKind = {
  ...overviewModel,
  Board: lazyBoard(() => import('./OverviewBoard').then((m) => m.OverviewBoard)),
}
