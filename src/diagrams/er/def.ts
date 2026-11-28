import { tr } from '../../i18n'
import type { ErDiagram } from '../../types'
import type { DiagramModel } from '../types'
import { newErDiagram, normalizeErDiagram, normalizeErProject } from './model'
import { toErMermaid } from './mermaid'
import { toPlantUML } from './plantuml'

// The ER diagram as data (no React): file format, summary and text exports. Its screens are added in ./index.ts.
export const erModel: DiagramModel<ErDiagram> = {
  type: 'er',
  group: 'data',
  label: tr('ER図'),
  description: tr('テーブルと関連'),
  icon: 'M4 5h16v14H4z M4 10h16 M10 10v9',
  create: newErDiagram,
  normalize: normalizeErDiagram,
  normalizeProject: normalizeErProject,
  summarize: (d) => tr('ER図 / テーブル{length} 関連{length2}', { length: d.placements.length, length2: d.relations.length }),
  exports: [
    { id: 'puml', label: tr('PlantUML (ER図)'), title: tr('PlantUMLに書き出し'), ext: '.puml', usesNameMode: true, generate: (p, d, mode) => toPlantUML(p, d, mode) },
    { id: 'mmd', label: tr('Mermaid (ER図)'), title: tr('Mermaidに書き出し'), ext: '.mmd', usesNameMode: true, generate: (p, d, mode) => toErMermaid(p, d, mode) },
  ],
}
