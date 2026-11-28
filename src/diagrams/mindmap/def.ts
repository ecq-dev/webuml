import { tr } from '../../i18n'
import type { MindmapDiagram } from '../../types'
import type { DiagramModel } from '../types'
import { toMindmapMarkdown, toMindmapMermaid } from './export'
import { newMindmapDiagram, normalizeMindmapDiagram } from './model'

// The mind map as data (no React): file format, summary and text exports. Its screens are added in ./index.ts.
export const mindmapModel: DiagramModel<MindmapDiagram> = {
  type: 'mindmap',
  group: 'other',
  label: tr('マインドマップ'),
  description: tr('中心のテーマから枝を広げて整理'),
  icon: 'M12 9.5a2.5 2.5 0 100 5 2.5 2.5 0 000-5z M9.6 11L5 8 M14.4 11L19 8 M9.6 13L5 16 M14.4 13L19 16 M3 6.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3z M21 6.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3z M3 14.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3z M21 14.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3z',
  create: newMindmapDiagram,
  normalize: normalizeMindmapDiagram,
  summarize: (d) => tr('マインドマップ / トピック{n}', { n: d.topics.length }),
  exports: [
    { id: 'mmd', label: tr('Mermaid (マインドマップ)'), title: tr('Mermaidに書き出し'), ext: '.mmd', generate: (p, d) => toMindmapMermaid(p, d) },
    { id: 'md', label: tr('アウトライン (Markdown)'), title: tr('アウトラインに書き出し'), ext: '.md', generate: (p, d) => toMindmapMarkdown(p, d) },
  ],
}
