import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { gitbranchModel } from './def'

export const gitbranchKind: DiagramKind = {
  ...gitbranchModel,
  Board: lazyBoard(() => import('./GitbranchBoard').then((m) => m.GitbranchBoard)),
}
