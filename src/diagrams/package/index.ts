import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { packageModel } from './def'

export const packageKind: DiagramKind = {
  ...packageModel,
  Board: lazyBoard(() => import('./PackageBoard').then((m) => m.PackageBoard)),
}
