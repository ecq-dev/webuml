import { lazyBoard } from '../lazyBoard'
import type { DiagramKind } from '../types'
import { sysmlActionModel, sysmlInterconnectModel, sysmlRequirementModel, sysmlStateModel, sysmlStructureModel } from './def'

// The SysML v2 views: their data (./def.ts) plus their screens.
export const sysmlRequirementKind: DiagramKind = { ...sysmlRequirementModel, Board: lazyBoard(() => import('./SysmlBoards').then((m) => m.SysmlRequirementBoard)) }
export const sysmlStructureKind: DiagramKind = { ...sysmlStructureModel, Board: lazyBoard(() => import('./SysmlBoards').then((m) => m.SysmlStructureBoard)) }
export const sysmlInterconnectKind: DiagramKind = { ...sysmlInterconnectModel, Board: lazyBoard(() => import('./SysmlBoards').then((m) => m.SysmlInterconnectBoard)) }
export const sysmlActionKind: DiagramKind = { ...sysmlActionModel, Board: lazyBoard(() => import('./SysmlBoards').then((m) => m.SysmlActionBoard)) }
export const sysmlStateKind: DiagramKind = { ...sysmlStateModel, Board: lazyBoard(() => import('./SysmlBoards').then((m) => m.SysmlStateBoard)) }
