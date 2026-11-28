import { tr } from '../../i18n'
import type { ActivityDiagram } from '../../types'
import type { DiagramModel } from '../types'
import { toActivityMarkdown, toActivityMermaid } from './export'
import { newActivityDiagram, normalizeActivityDiagram } from './model'

// The activity diagram as data (no React): file format, summary and text exports. Its screens are added in ./index.ts.
export const activityModel: DiagramModel<ActivityDiagram> = {
  type: 'activity',
  group: 'behavior',
  label: tr('アクティビティ図'),
  description: tr('処理の流れ(アクション・分岐・並行)'),
  icon: 'M12 3a2 2 0 100 4 2 2 0 000-4z M12 7v3 M7 10h10v4H7z M12 14v2 M12 16l5 3.5-5 3.5-5-3.5z',
  create: newActivityDiagram,
  normalize: normalizeActivityDiagram,
  summarize: (d) => tr('アクティビティ図 / 処理{n} 矢印{n2}', { n: d.nodes.filter((x) => x.kind === 'action').length, n2: d.flows.length }),
  exports: [
    { id: 'mmd', label: tr('Mermaid (フローチャート)'), title: tr('Mermaidに書き出し'), ext: '.mmd', generate: (p, d) => toActivityMermaid(p, d) },
    { id: 'md', label: tr('処理一覧 (Markdown)'), title: tr('一覧に書き出し'), ext: '.md', generate: (p, d) => toActivityMarkdown(p, d) },
  ],
}
