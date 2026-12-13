import { tr } from '../../i18n'
import type { TasklistDiagram } from '../../types'
import { newTasklist, normalizeTasklist, normalizeTasksOfProject } from '../../tasks/model'
import type { DiagramModel } from '../types'

// The task list diagram: one per project, showing every task registered from any object or diagram (the tasks are kept in `Project.tasks`).
// Its screens are in ./index.ts.
export const tasklistModel: DiagramModel<TasklistDiagram> = {
  type: 'tasklist',
  group: 'task',
  label: tr('ガントチャート'),
  description: tr('オブジェクトや図から登録したタスクを、ガントチャートや一覧で見る。分類・CSV出力(Redmine / Backlog)ができる'),
  icon: 'M5 4h14v16H5z M8 9l1.5 1.5L12 8 M14 9h2.5 M8 14l1.5 1.5L12 13 M14 14h2.5',
  create: newTasklist,
  normalize: normalizeTasklist,
  normalizeProject: normalizeTasksOfProject,
  // The summary of the project (not of the diagram) is where the counts are: the diagram only holds how the list is shown.
  summarize: () => tr('ガントチャート'),
  exports: [],
}
