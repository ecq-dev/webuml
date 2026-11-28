import { tr } from '../../i18n'
import type { TimingDiagram } from '../../types'
import type { DiagramModel } from '../types'
import { toTimingMarkdown, toTimingPlantUML } from './export'
import { newTimingDiagram, normalizeTimingDiagram } from './model'

// The timing diagram as data (no React): file format, summary and text exports. Its screens are added in ./index.ts.
export const timingModel: DiagramModel<TimingDiagram> = {
  type: 'timing',
  group: 'interaction',
  label: tr('タイミング図'),
  description: tr('時間の流れに沿った状態の変化'),
  icon: 'M3 16h5V8h6v8h7 M3 20h18',
  create: newTimingDiagram,
  normalize: normalizeTimingDiagram,
  summarize: (d) => tr('タイミング図 / ライフライン{n} メッセージ{n2}', { n: d.lines.length, n2: d.messages.length }),
  exports: [
    { id: 'puml', label: tr('PlantUML (タイミング図)'), title: tr('PlantUMLに書き出し'), ext: '.puml', generate: (p, d) => toTimingPlantUML(p, d) },
    { id: 'md', label: tr('状態の変化 (Markdown)'), title: tr('一覧に書き出し'), ext: '.md', generate: (p, d) => toTimingMarkdown(p, d) },
  ],
}
