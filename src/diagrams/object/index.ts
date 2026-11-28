import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { objectModel } from './def'

export const objectKind: DiagramKind = {
  ...objectModel,
  Board: lazyBoard(() => import('./ObjectBoard').then((m) => m.ObjectBoard)),
}
