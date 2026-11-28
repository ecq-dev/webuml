import { tr } from '../../i18n'
import type { ClassDiagram } from '../../types'
import type { DiagramModel } from '../types'
import { toClassMarkdown, toClassMermaid, toClassPlantUML } from './export'
import { newClassDiagram, normalizeClassDiagram } from './model'

// The class diagram as data (no React): file format, summary and text exports. Its screens are added in ./index.ts.
export const classModel: DiagramModel<ClassDiagram> = {
  type: 'class',
  group: 'structure',
  label: tr('クラス図'),
  description: tr('クラスの属性・操作と、クラス間の関係'),
  icon: 'M4 4h16v16H4z M4 9.5h16 M4 15h16',
  create: newClassDiagram,
  normalize: normalizeClassDiagram,
  elements: (d) => d.classes.map((c) => ({ id: c.id, name: c.name })),
  summarize: (d) => tr('クラス図 / クラス{n} 関係{n2}', { n: d.classes.length, n2: d.relations.length }),
  exports: [
    { id: 'puml', label: tr('PlantUML (クラス図)'), title: tr('PlantUMLに書き出し'), ext: '.puml', generate: (p, d) => toClassPlantUML(p, d) },
    { id: 'mmd', label: tr('Mermaid (クラス図)'), title: tr('Mermaidに書き出し'), ext: '.mmd', generate: (p, d) => toClassMermaid(p, d) },
    { id: 'md', label: tr('クラス定義書 (Markdown)'), title: tr('定義書に書き出し'), ext: '.md', generate: (p, d) => toClassMarkdown(p, d) },
  ],
}
