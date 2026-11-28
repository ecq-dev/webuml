import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { mindmapModel } from './def'

// The mind map: its data (./def.ts) plus its screens.
export const mindmapKind: DiagramKind = {
  ...mindmapModel,
  Board: lazyBoard(() => import('./MindmapBoard').then((m) => m.MindmapBoard)),
}
