import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { screenflowModel } from './def'

export const screenflowKind: DiagramKind = {
  ...screenflowModel,
  Board: lazyBoard(() => import('./ScreenflowBoard').then((m) => m.ScreenflowBoard)),
}
