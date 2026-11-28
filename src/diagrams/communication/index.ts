import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { communicationModel } from './def'

export const communicationKind: DiagramKind = {
  ...communicationModel,
  Board: lazyBoard(() => import('./CommunicationBoard').then((m) => m.CommunicationBoard)),
}
