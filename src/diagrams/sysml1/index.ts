import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { bddModel, ibdModel, parametricModel, requirementModel } from './def'

// The SysML v1 diagrams: their data (./def.ts) plus their screens.
export const bddKind: DiagramKind = { ...bddModel, Board: lazyBoard(() => import('./Boards').then((m) => m.BddBoard)) }
export const ibdKind: DiagramKind = { ...ibdModel, Board: lazyBoard(() => import('./Boards').then((m) => m.IbdBoard)) }
export const requirementKind: DiagramKind = { ...requirementModel, Board: lazyBoard(() => import('./Boards').then((m) => m.RequirementBoard)) }
export const parametricKind: DiagramKind = { ...parametricModel, Board: lazyBoard(() => import('./Boards').then((m) => m.ParametricBoard)) }
