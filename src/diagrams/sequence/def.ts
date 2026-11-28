import { tr } from '../../i18n'
import type { SequenceDiagram } from '../../types'
import type { DiagramModel } from '../types'
import { toSequenceMarkdown, toSequenceMermaid, toSequencePlantUML } from './export'
import { newSequenceDiagram, normalizeSequenceDiagram } from './model'

// The sequence diagram as data (no React): file format, summary and text exports. Its screens are added in ./index.ts.
export const sequenceModel: DiagramModel<SequenceDiagram> = {
  type: 'sequence',
  group: 'interaction',
  label: tr('シーケンス図'),
  description: tr('参加者どうしのメッセージのやり取り(時系列)'),
  icon: 'M5 4h5v4H5z M14 4h5v4h-5z M7.5 8v12 M16.5 8v12 M7.5 12h9 M16.5 16h-9',
  create: newSequenceDiagram,
  normalize: normalizeSequenceDiagram,
  links: (d) => d.fragments.flatMap((f) => (f.diagram ? [{ diagram: f.diagram }] : [])),
  // The frame stays and keeps the last name as its text (see `operands[0].guard`).
  dropLinks: (d, alive) => ({ ...d, fragments: d.fragments.map((f) => (f.diagram && !alive({ diagram: f.diagram }) ? (({ diagram: _, ...rest }) => rest)(f) : f)) }),
  summarize: (d) => tr('シーケンス図 / 参加者{n} メッセージ{n2}', { n: d.participants.length, n2: d.messages.length }),
  exports: [
    { id: 'puml', label: tr('PlantUML (シーケンス図)'), title: tr('PlantUMLに書き出し'), ext: '.puml', generate: (p, d) => toSequencePlantUML(p, d) },
    { id: 'mmd', label: tr('Mermaid (シーケンス図)'), title: tr('Mermaidに書き出し'), ext: '.mmd', generate: (p, d) => toSequenceMermaid(p, d) },
    { id: 'md', label: tr('メッセージ一覧 (Markdown)'), title: tr('一覧に書き出し'), ext: '.md', generate: (p, d) => toSequenceMarkdown(p, d) },
  ],
}
