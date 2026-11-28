import { boxBoard } from '../box/BoxBoard'
import { bddConfig, ibdConfig, parametricConfig, requirementConfig } from './def'

export const BddBoard = boxBoard(bddConfig)
export const IbdBoard = boxBoard(ibdConfig)
export const RequirementBoard = boxBoard(requirementConfig)
export const ParametricBoard = boxBoard(parametricConfig)
