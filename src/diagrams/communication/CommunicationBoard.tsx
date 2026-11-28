import { useStore } from '@xyflow/react'
import { useState } from 'react'
import { createPortal } from 'react-dom'
import { tr } from '../../i18n'
import type { BoxDiagram, Project, SequenceDiagram } from '../../types'
import { boxBoard } from '../box/BoxBoard'
import { linkChoices } from '../links'
import { communicationConfig, fromSequence } from './def'

// An empty diagram offers to start from a sequence diagram of the project.
function Start({ project, diagram, edit }: { project: Project; diagram: BoxDiagram; edit: (fn: (d: any) => any) => void }) {
  const stage = useStore((s) => s.domNode)?.closest('.uc-stage')
  const choices = linkChoices(project, ['sequence']) as SequenceDiagram[]
  const [pick, setPick] = useState('')
  const source = choices.find((d) => d.id === pick) ?? choices[0]
  if (diagram.nodes.length || !source || !stage) return null
  return createPortal(
    <div className="bx-start">
      <label className="f">
        {tr('シーケンス図から作る')}
        <select value={source.id} onChange={(e) => setPick(e.target.value)}>
          {choices.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </label>
      <button className="btn primary" onClick={() => edit((d: BoxDiagram) => fromSequence(source, d))}>
        {tr('作る')}
      </button>
    </div>,
    stage,
  )
}

export const CommunicationBoard = boxBoard(communicationConfig, Start)
