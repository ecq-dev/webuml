import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { componentModel } from './def'

// The component diagram: its data (./def.ts) plus its screens.
export const componentKind: DiagramKind = {
  ...componentModel,
  Board: lazyBoard(() => import('./ComponentBoard').then((m) => m.ComponentBoard)),
}
