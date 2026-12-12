import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { TasklistHeader } from '../../tasks/CsvButton'
import { tasklistModel } from './def'

// The task list: its data (./def.ts) plus its screen.
export const tasklistKind: DiagramKind = {
  ...tasklistModel,
  HeaderTools: TasklistHeader,
  Board: lazyBoard(() => import('./TasklistBoard').then((m) => m.TasklistBoard)),
}
