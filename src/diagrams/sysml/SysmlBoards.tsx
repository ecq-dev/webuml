import { boxBoard } from '../box/BoxBoard'
import { sysmlActionConfig, sysmlInterconnectConfig, sysmlRequirementConfig, sysmlStateConfig, sysmlStructureConfig } from './def'

export const SysmlRequirementBoard = boxBoard(sysmlRequirementConfig)
export const SysmlStructureBoard = boxBoard(sysmlStructureConfig)
export const SysmlInterconnectBoard = boxBoard(sysmlInterconnectConfig)
export const SysmlActionBoard = boxBoard(sysmlActionConfig)
export const SysmlStateBoard = boxBoard(sysmlStateConfig)
