import { tr } from '../../i18n'
import type { DeploymentDiagram } from '../../types'
import type { DiagramModel } from '../types'
import { toDeploymentMarkdown, toDeploymentPlantUML } from './export'
import { newDeploymentDiagram, normalizeDeploymentDiagram } from './model'

// The deployment diagram as data (no React): file format, summary and text exports. Its screens are added in ./index.ts.
export const deploymentModel: DiagramModel<DeploymentDiagram> = {
  type: 'deployment',
  group: 'structure',
  label: tr('配置図'),
  description: tr('サーバー・端末と、配置する成果物・通信'),
  icon: 'M4 8l3-3h13v11l-3 3H4z M4 8h13v11 M17 8l3-3 M8 12h5 M8 15h3',
  create: newDeploymentDiagram,
  normalize: normalizeDeploymentDiagram,
  summarize: (d) => tr('配置図 / ノード{n} 接続{n2}', { n: d.nodes.length, n2: d.links.length }),
  exports: [
    { id: 'puml', label: tr('PlantUML (配置図)'), title: tr('PlantUMLに書き出し'), ext: '.puml', generate: (p, d) => toDeploymentPlantUML(p, d) },
    { id: 'md', label: tr('配置一覧 (Markdown)'), title: tr('一覧に書き出し'), ext: '.md', generate: (p, d) => toDeploymentMarkdown(p, d) },
  ],
}
