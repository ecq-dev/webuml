import { tr } from '../../i18n'
import type { UcDiagram } from '../../types'
import type { DiagramModel } from '../types'
import { toUseCaseMarkdown, toUseCasePlantUML } from './export'
import { newUcDiagram, normalizeUcDiagram, normalizeUcProject } from './model'

// The use case diagram as data (no React): file format, summary and text exports. Its screens are added in ./index.ts.
export const usecaseModel: DiagramModel<UcDiagram> = {
  type: 'usecase',
  group: 'behavior',
  label: tr('ユースケース図'),
  description: tr('アクターとユースケースの定義'),
  icon: 'M6 4.5a1.8 1.8 0 100 .01 M6 7.5v5 M3 9.5h6 M6 12.5l-2.5 4 M6 12.5l2.5 4 M14 15a5 3.6 0 1010 0 5 3.6 0 10-14 0',
  create: newUcDiagram,
  normalize: normalizeUcDiagram,
  normalizeProject: normalizeUcProject,
  summarize: (d) => tr('ユースケース図 / UC{n} アクター{n2}', { n: d.ucPlacements.filter((p) => p.kind === 'usecase').length, n2: d.ucPlacements.filter((p) => p.kind === 'actor').length }),
  exports: [
    { id: 'puml', label: tr('PlantUML (ユースケース図)'), title: tr('PlantUMLに書き出し'), ext: '.puml', generate: (p, d) => toUseCasePlantUML(p, d) },
    { id: 'md', label: tr('ユースケース定義書 (Markdown)'), title: tr('定義書に書き出し'), ext: '.md', generate: (p, d) => toUseCaseMarkdown(p, d) },
  ],
}
