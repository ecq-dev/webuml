import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { profileModel } from './def'

export const profileKind: DiagramKind = {
  ...profileModel,
  Board: lazyBoard(() => import('./ProfileBoard').then((m) => m.ProfileBoard)),
}
