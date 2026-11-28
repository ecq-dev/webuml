import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { usecaseModel } from './def'
import { TidyHeader } from '../TidyHeader'

// The use case diagram: its data (./def.ts) plus its screens.
export const usecaseKind: DiagramKind = {
  ...usecaseModel,
  Board: lazyBoard(() => import('./UseCaseBoard').then((m) => m.UseCaseBoard)),
  HeaderTools: TidyHeader,
}
