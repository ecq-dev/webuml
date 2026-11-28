import type { DiagramType } from '../types'
import { packageModel } from './package/def'
import { objectModel } from './object/def'
import { compositeModel } from './composite/def'
import { profileModel } from './profile/def'
import { communicationModel } from './communication/def'
import { overviewModel } from './overview/def'
import { timingModel } from './timing/def'
import { flowchartModel } from './flowchart/def'
import { screenflowModel } from './screenflow/def'
import { networkModel } from './network/def'
import { sysmlActionModel, sysmlInterconnectModel, sysmlRequirementModel, sysmlStateModel, sysmlStructureModel } from './sysml/def'
import { bddModel, ibdModel, parametricModel, requirementModel } from './sysml1/def'
import { activityModel } from './activity/def'
import { classModel } from './class/def'
import { componentModel } from './component/def'
import { deploymentModel } from './deployment/def'
import { erModel } from './er/def'
import type { DiagramModel } from './types'
import { sequenceModel } from './sequence/def'
import { stateModel } from './state/def'
import { mindmapModel } from './mindmap/def'
import { usecaseModel } from './usecase/def'

// The data side of every diagram kind (no React), for reading / writing project files.
// Adding a kind: its model here and its screens in ./index.ts.
export const MODELS: DiagramModel[] = [erModel, classModel, objectModel, packageModel, componentModel, compositeModel, deploymentModel, profileModel, usecaseModel, activityModel, stateModel, sequenceModel, communicationModel, overviewModel, timingModel, requirementModel, bddModel, ibdModel, parametricModel, sysmlRequirementModel, sysmlStructureModel, sysmlInterconnectModel, sysmlActionModel, sysmlStateModel, flowchartModel, screenflowModel, networkModel, mindmapModel]
export const modelOf = (type: DiagramType | string): DiagramModel | undefined => MODELS.find((m) => m.type === type)
