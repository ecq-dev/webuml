import { tr } from '../../i18n'
import type { ComponentDiagram } from '../../types'
import type { DiagramModel } from '../types'
import { toComponentMarkdown, toComponentPlantUML } from './export'
import { newComponentDiagram, normalizeComponentDiagram } from './model'

// The component diagram as data (no React): file format, summary and text exports. Its screens are added in ./index.ts.
export const componentModel: DiagramModel<ComponentDiagram> = {
  type: 'component',
  group: 'structure',
  label: tr('コンポーネント図'),
  description: tr('部品と、提供・要求するインターフェース'),
  icon: 'M8 5h12v14H8z M4 8h7v3H4z M4 13h7v3H4z',
  create: newComponentDiagram,
  normalize: normalizeComponentDiagram,
  summarize: (d) => tr('コンポーネント図 / コンポーネント{n} インターフェース{n2}', { n: d.components.filter((c) => c.kind === 'component').length, n2: d.components.filter((c) => c.kind === 'interface').length }),
  exports: [
    { id: 'puml', label: tr('PlantUML (コンポーネント図)'), title: tr('PlantUMLに書き出し'), ext: '.puml', generate: (p, d) => toComponentPlantUML(p, d) },
    { id: 'md', label: tr('コンポーネント一覧 (Markdown)'), title: tr('一覧に書き出し'), ext: '.md', generate: (p, d) => toComponentMarkdown(p, d) },
  ],
}
