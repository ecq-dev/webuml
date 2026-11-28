import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { classModel } from './def'
import { ClassHeader } from './Tools'

// The class diagram: its data (./def.ts) plus its screens.
export const classKind: DiagramKind = {
  ...classModel,
  Board: lazyBoard(() => import('./ClassBoard').then((m) => m.ClassBoard)),
  HeaderTools: ClassHeader,
}
