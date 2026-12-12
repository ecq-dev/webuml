import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { wireframeModel } from './def'

export const wireframeKind: DiagramKind = {
  ...wireframeModel,
  Board: lazyBoard(() => import('./WireframeBoard').then((m) => m.WireframeBoard)),
}
