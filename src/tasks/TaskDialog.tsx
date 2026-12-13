import { useState } from 'react'
import { Modal } from '../Dialogs'
import { tr } from '../i18n'
import { Confirm } from '../ui'
import type { Diagram, Project, Task } from '../types'
import { defaultFields, newTask } from './model'
import { originOf, tasksFor, withoutTask, withTask } from './tasks'
import { TaskForm } from './TaskForm'

// Registering a task from the object (or diagram) a hold chose: the tasks that were already made from it are shown to be edited; a new one starts from what was chosen.
// The task is saved when 保存 is pressed (one change in the project, one undo).
export function TaskDialog({
  project,
  diagram,
  objectId,
  commit,
  onOpenList,
  onClose,
}: {
  project: Project
  diagram: Diagram
  objectId: string
  commit: (fn: (p: Project) => Project) => void
  onOpenList: () => void
  onClose: () => void
}) {
  const origin = originOf(project, diagram, objectId)
  const existing = tasksFor(project, diagram.id, origin.objectId)
  const fresh = () => newTask({ title: origin.objectName || origin.diagramName, origin, fields: defaultFields(project) })
  // The first task already there, or a new one; `adding` starts another for an object that has some.
  const [task, setTask] = useState<Task>(() => existing[0] ?? fresh())
  const saved = existing.some((t) => t.id === task.id)
  const save = () => {
    commit((p) => withTask(p, { ...task, title: task.title.trim() || origin.objectName || origin.diagramName }))
    onClose()
  }
  return (
    <Modal title={saved ? tr('タスクを編集') : tr('タスクを登録')} onClose={onClose} keep>
      {existing.length > 0 && (
        <div className="seg task-pick" role="group" aria-label={tr('この作成元のタスク')}>
          {existing.map((t) => (
            <button key={t.id} className={`btn${t.id === task.id ? ' on' : ''}`} aria-pressed={t.id === task.id} onClick={() => setTask(t)}>
              {t.title || tr('(件名なし)')}
            </button>
          ))}
          <button className="btn" aria-pressed={!saved} onClick={() => setTask(fresh())}>
            {tr('＋ 別のタスク')}
          </button>
        </div>
      )}
      <TaskForm project={project} task={task} onChange={setTask} autoFocus />
      <div className="row task-actions">
        <button className="btn primary" onClick={save}>
          {tr('保存')}
        </button>
        <button className="btn" onClick={() => (onClose(), onOpenList())}>
          {tr('ガントチャートを開く')}
        </button>
        {saved && (
          <Confirm
            label={tr('このタスクを削除')}
            onYes={() => {
              commit((p) => withoutTask(p, task.id))
              onClose()
            }}
          />
        )}
      </div>
    </Modal>
  )
}
