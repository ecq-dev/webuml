import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { sequenceModel } from './def'

// The sequence diagram: its data (./def.ts) plus its screens.
export const sequenceKind: DiagramKind = {
  ...sequenceModel,
  Board: lazyBoard(() => import('./SequenceBoard').then((m) => m.SequenceBoard)),
}
