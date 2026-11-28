import { tr } from '../../i18n'
import type { StateDiagram } from '../../types'
import type { DiagramModel } from '../types'
import { toStateMarkdown, toStateMermaid } from './export'
import { newStateDiagram, normalizeStateDiagram } from './model'

// The state machine diagram as data (no React): file format, summary and text exports. Its screens are added in ./index.ts.
export const stateModel: DiagramModel<StateDiagram> = {
  type: 'state',
  group: 'behavior',
  label: tr('状態遷移図'),
  description: tr('状態と、イベントによる遷移'),
  icon: 'M4 7a3 3 0 013-3h4a3 3 0 013 3v2a3 3 0 01-3 3H7a3 3 0 01-3-3z M14 17a3 3 0 013-3h2a3 3 0 013 3 3 3 0 01-3 3h-2a3 3 0 01-3-3z M11 9l5 5',
  create: newStateDiagram,
  normalize: normalizeStateDiagram,
  summarize: (d) => tr('状態遷移図 / 状態{n} 遷移{n2}', { n: d.states.filter((s) => s.kind === 'state').length, n2: d.transitions.length }),
  exports: [
    { id: 'mmd', label: tr('Mermaid (状態遷移図)'), title: tr('Mermaidに書き出し'), ext: '.mmd', generate: (p, d) => toStateMermaid(p, d) },
    { id: 'md', label: tr('状態一覧 (Markdown)'), title: tr('一覧に書き出し'), ext: '.md', generate: (p, d) => toStateMarkdown(p, d) },
  ],
}
