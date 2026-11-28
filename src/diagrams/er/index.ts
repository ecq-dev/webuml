import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { erModel } from './def'
import { ErHeader } from './ErHeader'
import { ErTools } from './ErTools'

// The ER diagram: its data (./def.ts) plus its screens.
export const erKind: DiagramKind = {
  ...erModel,
  tablePlugins: true,
  Board: lazyBoard(() => import('./ErBoard').then((m) => m.ErBoard)),
  ToolsSection: ErTools,
  HeaderTools: ErHeader,
}
