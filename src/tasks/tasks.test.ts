import { describe, expect, it } from 'vitest'
import { migrate, newProject } from '../project'
import { newBoxNode } from '../diagrams/box/kit'
import { screenflowConfig } from '../diagrams/screenflow/def'
import { MODELS } from '../diagrams/models'
import type { BoxDiagram, Project, Task, TaskSortKey } from '../types'
import { DIAGRAM_DOC, docName } from '../docs/docs'
import {
  hoursPerDayOf,
  formatHours,
  hoursFromUnit,
  hoursToUnit,
  hoursUnitOf,
  normalizeTask,
  columnsOf,
  defaultFields,
  newTask,
  normalizeTaskFields,
  optionRenames,
  parseOptions,
  withFieldsEdited,
} from './model'
import { normalizeTasklist } from './model'
import {
  withoutTasks,
  withTasksPatched,
  applyBulk,
  doneOf,
  taskStats,
  sortByField,
  sortTasks,
  matchFields,
  NOT_SET,
  classOf,
  descriptionOf,
  docOfTask,
  ensureTasklist,
  groupTasks,
  matchTask,
  originOf,
  tasksFor,
  tasksToCsv,
  withoutTask,
  withTask,
} from './tasks'

const screenflow = (): { p: Project; d: BoxDiagram; screenId: string } => {
  const d = MODELS.find((m) => m.type === 'screenflow')!.create('遷移') as BoxDiagram
  const n = { ...newBoxNode(screenflowConfig, 1, 'screen', 0, 0), name: 'ログイン画面' }
  const dd = { ...d, nodes: [n] }
  return { p: { ...newProject('P'), diagrams: [dd] }, d: dd, screenId: n.id }
}

describe('where a task comes from', () => {
  it('keeps the diagram, the object and its kind', () => {
    const { p, d, screenId } = screenflow()
    const o = originOf(p, d, screenId)
    expect(o).toMatchObject({ diagramId: d.id, diagramType: 'screenflow', objectId: screenId, objectName: 'ログイン画面', objectKind: '画面' })
  })
  it('is the diagram itself for the diagram hold', () => {
    const { p, d } = screenflow()
    expect(originOf(p, d, DIAGRAM_DOC)).toMatchObject({ objectId: '', objectName: '', objectKind: '' })
  })
  it('finds the tasks of an object, and of the diagram', () => {
    const { p, d, screenId } = screenflow()
    const t1 = newTask({ title: 'a', origin: originOf(p, d, screenId) })
    const t2 = newTask({ title: 'b', origin: originOf(p, d, DIAGRAM_DOC) })
    const q = withTask(withTask(p, t1), t2)
    expect(tasksFor(q, d.id, screenId).map((t) => t.title)).toEqual(['a'])
    expect(tasksFor(q, d.id, DIAGRAM_DOC).map((t) => t.title)).toEqual(['b'])
    expect(withoutTask(withoutTask(q, t1.id), t2.id).tasks).toBeUndefined()
  })
})

describe('the task list diagram', () => {
  it('is made once', () => {
    const p = newProject('P')
    const a = ensureTasklist(p)
    expect(a.project.diagrams.filter((d) => d.type === 'tasklist')).toHaveLength(1)
    expect(ensureTasklist(a.project).project).toBe(a.project)
  })
  it('keeps one of them when a file has two, and survives saving and opening with its tasks', () => {
    const { project } = ensureTasklist(newProject('P'))
    const second = MODELS.find((m) => m.type === 'tasklist')!.create('もう一つ')
    const t = newTask({ title: 'x', hours: 1.5, priority: 'high', assignee: 'kin', start: '2026-12-07' })
    const p = { ...project, diagrams: [...project.diagrams, second], tasks: [t] }
    const back = migrate(JSON.parse(JSON.stringify(p)))
    expect(back.diagrams.filter((d) => d.type === 'tasklist')).toHaveLength(1)
    expect(back.tasks).toEqual([t])
  })
  it('drops what is not a valid value of a task', () => {
    const p = migrate({ version: 2, name: 'P', entities: [], diagrams: [], tasks: [{ id: 't', title: 'x', status: 'weird', priority: 'weird', start: '12/07', hours: -3 }] })
    expect(p.tasks![0]).toMatchObject({ status: 'todo', priority: '', start: '', hours: null })
  })
})

describe('classifying', () => {
  const { p, d, screenId } = screenflow()
  const a = newTask({ title: 'a', origin: originOf(p, d, screenId), priority: 'high', assignee: 'kin' })
  const b = newTask({ title: 'b', origin: originOf(p, d, DIAGRAM_DOC), status: 'done' })
  const c = newTask({ title: 'c' })
  it('is by the kind of diagram and of object by itself', () => {
    expect(classOf(a, 'auto')).toBe('画面遷移図 › 画面')
    expect(classOf(b, 'auto')).toBe('画面遷移図 › 図全体')
    expect(classOf(c, 'auto')).toBe('その他(作成元なし)')
  })
  it('groups by a field, the higher priority first', () => {
    expect(groupTasks([c, a], 'priority').map((g) => g.name)).toEqual(['高', '指定なし'])
    expect(
      groupTasks([a, c], 'assignee')
        .map((g) => g.name)
        .sort(),
    ).toEqual(['kin', '未割り当て'].sort())
  })
  it('puts what is done last within a group', () => {
    const early = newTask({ title: 'early', status: 'done' })
    const late = newTask({ title: 'late' })
    expect(groupTasks([early, late], 'status').flatMap((g) => g.tasks.map((t) => t.title))).toEqual(expect.arrayContaining(['early', 'late']))
    expect(groupTasks([early, late], 'auto')[0].tasks.map((t) => t.title)).toEqual(['late', 'early'])
  })
})

describe('CSV', () => {
  const { p, d, screenId } = screenflow()
  const a = newTask({ title: 'レイアウト, 作成', note: '一行目\n"二行目"', origin: originOf(p, d, screenId), priority: 'urgent', assignee: '田中', start: '2026-12-07', hours: 2.5 })
  const done = newTask({ title: '済み', status: 'done' })
  it('has the Redmine columns, quotes what needs it and says where the task came from', () => {
    const rows = tasksToCsv(p, [a, done], { format: 'redmine', includeDone: false }).split('\r\n')
    expect(rows[0]).toBe('題名,説明,優先度,担当者,開始日,予定工数,ステータス,カテゴリ,進捗率')
    expect(rows[1]).toContain('"レイアウト, 作成"')
    expect(rows[1]).toContain('急いで')
    expect(rows[1]).toContain('2026-12-07,2.5,新規')
    expect(tasksToCsv(p, [a, done], { format: 'redmine', includeDone: false })).not.toContain('済み')
    expect(tasksToCsv(p, [a, done], { format: 'redmine', includeDone: true })).toContain('済み')
    expect(tasksToCsv(p, [a], { format: 'redmine', includeDone: false })).toContain('作成元: 遷移 › ログイン画面(画面)')
  })
  it('has the Backlog columns with their own names for priority and status', () => {
    const csv = tasksToCsv(p, [a], { format: 'backlog', includeDone: false })
    expect(csv.split('\r\n')[0]).toBe('件名,詳細,開始日,予定時間,種別,カテゴリー,優先度,状態,担当者')
    expect(csv).toContain('2026/12/07,2.5,タスク,')
    expect(csv).toContain(',高,未対応,田中')
  })
  it('can use the English names of Redmine', () => {
    const csv = tasksToCsv(p, [a], { format: 'redmine', redmineLang: 'en', includeDone: false })
    expect(csv.split('\r\n')[0].startsWith('Subject,')).toBe(true)
    expect(csv).toContain(',Urgent,')
  })
  it('writes every field in the plain form', () => {
    expect(tasksToCsv(p, [a], { format: 'plain', includeDone: true }).split('\r\n')[0].split(',')).toHaveLength(11)
  })
})

describe('search', () => {
  const { p, d, screenId } = screenflow()
  const a = newTask({ title: 'ログイン画面のレイアウト', note: '## 手順\nFigmaで作る', origin: originOf(p, d, screenId), assignee: '田中', priority: 'high' })
  const b = newTask({ title: '会員登録API', assignee: 'Suzuki', status: 'done' })
  it('finds a part of the title, the assignee, the detail or the origin, in any case', () => {
    expect(matchTask(a, 'レイアウト')).toBe(true)
    expect(matchTask(a, '田中')).toBe(true)
    expect(matchTask(a, 'figma')).toBe(true)
    expect(matchTask(a, '遷移')).toBe(true)
    expect(matchTask(b, 'SUZU')).toBe(true)
    expect(matchTask(b, '田中')).toBe(false)
  })
  it('needs every word, and shows all for an empty search', () => {
    expect(matchTask(a, 'ログイン 田中')).toBe(true)
    expect(matchTask(a, 'ログイン　鈴木')).toBe(false)
    expect(matchTask(a, '  ')).toBe(true)
  })
  it('finds by the state and the priority as they are shown', () => {
    expect(matchTask(b, '完了')).toBe(true)
    expect(matchTask(a, '高')).toBe(true)
  })
})

describe('the Markdown of a task (F3)', () => {
  it('is kept in the docs of the task list diagram, and goes to the description and the search', () => {
    const t = newTask({ title: 'T', note: '短い説明' })
    const { project } = ensureTasklist(newProject('P'))
    const list = project.diagrams.find((d) => d.type === 'tasklist')!
    const p = { ...project, tasks: [t], diagrams: project.diagrams.map((d) => (d.id === list.id ? { ...d, docs: { [t.id]: '## やること\nFigmaで作る' } } : d)) }
    expect(docOfTask(p, t.id)).toContain('Figma')
    expect(descriptionOf(p, t)).toBe('短い説明\n\n## やること\nFigmaで作る')
    expect(matchTask(t, 'figma')).toBe(false)
    expect(matchTask(t, 'figma', docOfTask(p, t.id))).toBe(true)
  })
  it('names the task for the pane', () => {
    const t = newTask({ title: '決済の実装' })
    const { project } = ensureTasklist(newProject('P'))
    const list = project.diagrams.find((d) => d.type === 'tasklist')!
    expect(docName({ ...project, tasks: [t] }, list, t.id)).toBe('決済の実装')
  })
})

describe('task fields', () => {
  const base = () => {
    const project = {
      ...newProject('P'),
      taskFields: [
        { id: 'f1', name: '工程', options: ['設計', '製造', 'テスト'] },
        { id: 'f2', name: 'バージョン', options: [] },
      ],
    }
    const t1 = newTask({ title: 'a', fields: { f1: '設計', f2: '1.0' } })
    const t2 = newTask({ title: 'b', fields: { f1: 'テスト' } })
    const t3 = newTask({ title: 'c' })
    return { project, t1, t2, t3, p: { ...project, tasks: [t1, t2, t3] } as Project }
  }
  it('groups by a field in the order of its options, not set last', () => {
    const { project, t1, t2, t3 } = base()
    expect(groupTasks([t3, t2, t1], 'field:f1', project.taskFields).map((g) => g.name)).toEqual(['設計', 'テスト', '未設定'])
    expect(classOf(t1, 'field:f2')).toBe('1.0')
  })
  it('renaming a choice follows in the tasks, deleting one clears it', () => {
    const { p, t1, t2 } = base()
    const renamed = withFieldsEdited(p, (f) => f.map((x) => (x.id === 'f1' ? { ...x, options: ['設計', '実装', 'テスト'] } : x)), [{ field: 'f1', from: '製造', to: '実装' }])
    expect(renamed.tasks![0].fields).toEqual(t1.fields)
    const r2 = withFieldsEdited(p, (f) => f.map((x) => (x.id === 'f1' ? { ...x, options: ['設計', '実装', 'テスト'] } : x)), [{ field: 'f1', from: 'テスト', to: '実装' }])
    expect(r2.tasks![1].fields).toEqual({ f1: '実装' })
    const cleared = withFieldsEdited(p, (f) => f.map((x) => (x.id === 'f1' ? { ...x, options: ['設計', '製造'] } : x)), [{ field: 'f1', from: 'テスト', to: '' }])
    expect(cleared.tasks![1].fields).toEqual({})
    expect(t2.fields).toEqual({ f1: 'テスト' })
  })
  it('deleting a field takes its values off the tasks', () => {
    const { p } = base()
    const q = withFieldsEdited(p, (f) => f.filter((x) => x.id !== 'f1'))
    expect(q.taskFields!.map((f) => f.id)).toEqual(['f2'])
    expect(q.tasks![0].fields).toEqual({ f2: '1.0' })
    expect(withFieldsEdited(q, () => []).taskFields).toBeUndefined()
  })
  it('survives saving and opening; drops empty names, repeated choices and values of fields that are gone', () => {
    const { p } = base()
    const back = migrate(JSON.parse(JSON.stringify({ ...p, taskFields: [...p.taskFields!, { id: 'x', name: '  ', options: ['a'] }, { id: 'f3', name: '重複', options: ['a', 'a', ' ', 'b'] }] })))
    expect(back.taskFields!.map((f) => f.id)).toEqual(['f1', 'f2', 'f3'])
    expect(back.taskFields![2].options).toEqual(['a', 'b'])
    const gone = migrate({ ...JSON.parse(JSON.stringify(p)), taskFields: [p.taskFields![0]] })
    expect(gone.tasks![0].fields).toEqual({ f1: '設計' })
  })
  it('is searched and written to the CSV as columns of their own', () => {
    const { p, t1 } = base()
    expect(matchTask(t1, '1.0')).toBe(true)
    const csv = tasksToCsv(p, [t1], { format: 'plain', includeDone: true }).split('\r\n')
    expect(csv[0].endsWith(',工程,バージョン')).toBe(true)
    expect(csv[1].endsWith(',設計,1.0')).toBe(true)
  })
})

describe('the choices of a task field as lines of text', () => {
  it('parses one choice a line: trimmed, no blank lines, no repeats', () => {
    expect(parseOptions(' 設計 \r\n\n製造\n設計\nテスト\n')).toEqual(['設計', '製造', 'テスト'])
  })
  it('finds the renamed and the removed choices', () => {
    expect(optionRenames(['設計', '製造', 'テスト'], ['設計', '実装', 'テスト'])).toEqual([{ from: '製造', to: '実装' }])
    expect(optionRenames(['設計', '製造', 'テスト'], ['設計', 'テスト'])).toEqual([{ from: '製造', to: '' }])
    expect(optionRenames(['設計', 'テスト'], ['設計', '製造', 'テスト'])).toEqual([])
    expect(optionRenames(['設計'], ['設計', '製造'])).toEqual([])
  })
})

describe('the default of a task field', () => {
  const field = { id: 'f1', name: '工程', options: ['設計', '製造', 'テスト'], default: '製造' }
  it('is what a new task starts with', () => {
    expect(defaultFields({ taskFields: [field, { id: 'f2', name: 'v', options: [] }] })).toEqual({ f1: '製造' })
  })
  it('follows its choice when renamed and goes with it when deleted', () => {
    const p = { ...newProject('P'), taskFields: [field] }
    const renamed = withFieldsEdited(p, (f) => f.map((x) => ({ ...x, options: ['設計', '実装', 'テスト'] })), [{ field: 'f1', from: '製造', to: '実装' }])
    expect(renamed.taskFields![0].default).toBe('実装')
    const gone = withFieldsEdited(p, (f) => f.map((x) => ({ ...x, options: ['設計', 'テスト'] })), [{ field: 'f1', from: '製造', to: '' }])
    expect(gone.taskFields![0].default).toBeUndefined()
  })
  it('is dropped on opening when it is not among the choices', () => {
    expect(normalizeTaskFields([{ ...field, default: '無い' }])[0].default).toBeUndefined()
    expect(normalizeTaskFields([field])[0].default).toBe('製造')
  })
})

describe('searching by the values of the task fields', () => {
  const a = newTask({ title: 'a', fields: { f1: '設計', f2: '1.0' } })
  const b = newTask({ title: 'b', fields: { f1: 'テスト' } })
  it('takes the tasks with every value wanted; empty takes any, NOT_SET the tasks without one', () => {
    expect([a, b].filter((t) => matchFields(t, {}))).toHaveLength(2)
    expect([a, b].filter((t) => matchFields(t, { f1: '設計' }))).toEqual([a])
    expect([a, b].filter((t) => matchFields(t, { f1: '', f2: NOT_SET }))).toEqual([b])
    expect([a, b].filter((t) => matchFields(t, { f1: 'テスト', f2: '1.0' }))).toEqual([])
  })
})

describe('the order by a task field', () => {
  const fields = [{ id: 'f1', name: '工程', options: ['設計', '製造', 'テスト'] }]
  const mk = (title: string, v?: string) => newTask({ title, fields: v ? { f1: v } : {} })
  const [a, b, c, d] = [mk('a', 'テスト'), mk('b', '設計'), mk('c'), mk('d', '製造')]
  it('goes by the order of the choices, ascending or descending, what is not set last either way', () => {
    expect(sortByField([a, b, c, d], { by: 'field:f1' }, fields).map((t) => t.title)).toEqual(['b', 'd', 'a', 'c'])
    expect(sortByField([a, b, c, d], { by: 'field:f1', desc: true }, fields).map((t) => t.title)).toEqual(['a', 'd', 'b', 'c'])
  })
  it('is the usual order when no field is chosen or it is gone', () => {
    expect(sortByField([a, b], {}, fields)).toEqual(sortTasks([a, b]))
    expect(sortByField([a, b], { by: 'field:zz' }, fields)).toEqual(sortTasks([a, b]))
  })
  it('is kept in the diagram and dropped when it is not a field', () => {
    const l = normalizeTasklist({ sortBy: 'field:f1', sortDesc: true }, { id: 'x', name: 'n' })
    expect([l.sortBy, l.sortDesc]).toEqual(['field:f1', true])
    expect(normalizeTasklist({ sortBy: 'title', sortDesc: true }, { id: 'x', name: 'n' }).sortBy).toBeUndefined()
  })
})

describe('the figures of the list and the order without groups', () => {
  const fields = [{ id: 'f1', name: '工程', options: ['設計', '製造'] }]
  const mk = (title: string, o: Partial<Task> = {}) => newTask({ title, ...o })
  it('counts by state, hours, priority, assignee and field', () => {
    const list = [mk('a', { status: 'done', hours: 2, fields: { f1: '設計' } }), mk('b', { hours: 3, priority: 'high', assignee: '田中', fields: { f1: '設計' } }), mk('c', { status: 'doing' })]
    const s = Object.fromEntries(taskStats(list, fields).map((x) => [x.label, x.value]))
    expect(s['合計']).toBe('3件')
    expect(s['完了']).toBe('1件')
    expect(s['未完了']).toBe('2件')
    expect(s['進捗']).toBe('33%')
    expect(s['合計工数']).toBe('5人時')
    expect(s['未完了工数']).toBe('3人時')
    expect(s['工数未入力']).toBe('1件')
    expect(s['担当者別(未完了)']).toBe('田中 1')
    expect(s['工程']).toBe('設計 2 未設定 1')
  })
  it('does not break on an empty list', () => {
    expect(taskStats([]).find((x) => x.label === '進捗')?.value).toBe('-')
  })
  it('orders the whole list when not grouped', () => {
    const a = mk('a', { fields: { f1: '製造' } })
    const b = mk('b', { fields: { f1: '設計' } })
    const g = groupTasks([a, b], 'none', fields, { by: 'field:f1' })
    expect(g).toHaveLength(1)
    expect(g[0].tasks.map((t) => t.title)).toEqual(['b', 'a'])
    expect(groupTasks([a, b], 'none', fields, { by: 'field:f1', desc: true })[0].tasks.map((t) => t.title)).toEqual(['a', 'b'])
  })
  it('puts the groups of the field in the order too', () => {
    const a = mk('a', { fields: { f1: '製造' } })
    const b = mk('b', { fields: { f1: '設計' } })
    expect(groupTasks([a, b], 'field:f1', fields, { by: 'field:f1', desc: true }).map((x) => x.name)).toEqual(['製造', '設計'])
  })
})

describe('the order by the fixed items', () => {
  const mk = (title: string, o: Partial<Task>) => newTask({ title, ...o })
  const a = mk('a', { status: 'done', priority: 'low', start: '2026-03-01', hours: 8 })
  const b = mk('b', { status: 'todo', priority: 'urgent', start: '2026-01-01', hours: 2 })
  const c = mk('c', { status: 'doing' })
  const names = (by: TaskSortKey, desc = false) => sortByField([a, b, c], { by, desc }).map((t) => t.title)
  it('orders by state, priority, start and hours, what has none last either way', () => {
    expect(names('status')).toEqual(['b', 'c', 'a'])
    expect(names('status', true)).toEqual(['a', 'c', 'b'])
    expect(names('priority')).toEqual(['a', 'b', 'c'])
    expect(names('priority', true)).toEqual(['b', 'a', 'c'])
    expect(names('start')).toEqual(['b', 'a', 'c'])
    expect(names('start', true)).toEqual(['a', 'b', 'c'])
    expect(names('hours')).toEqual(['b', 'a', 'c'])
    expect(names('hours', true)).toEqual(['a', 'b', 'c'])
  })
  it('puts the higher priority first in the usual order', () => {
    expect(sortTasks([mk('l', { priority: 'low' }), mk('u', { priority: 'urgent' })]).map((t) => t.title)).toEqual(['u', 'l'])
  })
  it('is kept in the diagram', () => {
    expect(normalizeTasklist({ sortBy: 'hours' }, { id: 'x', name: 'n' }).sortBy).toBe('hours')
    expect(normalizeTasklist({ sortBy: 'title' }, { id: 'x', name: 'n' }).sortBy).toBeUndefined()
  })
})

describe('the columns of the table', () => {
  it('lists the fixed ones and the fields, the title fixed', () => {
    const cols = columnsOf([{ id: 'f1', name: '工程', options: [] }])
    expect(cols.map((c) => c.id)).toEqual(['status', 'title', 'prio', 'field:f1', 'who', 'start', 'hours', 'progress', 'from'])
    expect(cols.filter((c) => c.fixed).map((c) => c.id)).toEqual(['title'])
  })
  it('keeps the hidden ones in the diagram, never the title', () => {
    expect(normalizeTasklist({ hiddenColumns: ['who', 'title', 3] }, { id: 'x', name: 'n' }).hiddenColumns).toEqual(['who'])
    expect(normalizeTasklist({ hiddenColumns: ['title'] }, { id: 'x', name: 'n' }).hiddenColumns).toBeUndefined()
  })
})

describe('the progress of a task', () => {
  it('is kept in steps of 5 between 0 and 100', () => {
    expect(normalizeTask({ title: 'a', progress: 37 }).progress).toBe(35)
    expect(normalizeTask({ title: 'a', progress: 120 }).progress).toBe(100)
    expect(normalizeTask({ title: 'a', progress: -4 }).progress).toBe(0)
    expect(normalizeTask({ title: 'a', progress: 'x' as unknown as number }).progress).toBe(0)
    expect(newTask().progress).toBe(0)
  })
  it('counts as 100 when done; goes to the CSV; orders the list', () => {
    const a = newTask({ title: 'a', progress: 45 })
    const b = newTask({ title: 'b', status: 'done', progress: 10 })
    expect(doneOf(a)).toBe(45)
    expect(doneOf(b)).toBe(100)
    const p = { ...newProject('P'), tasks: [a] }
    const csv = tasksToCsv(p, [a], { format: 'plain', includeDone: true }).split('\r\n')
    expect(csv[0].endsWith('進捗率(%)')).toBe(true)
    expect(csv[1].endsWith(',45')).toBe(true)
    expect(tasksToCsv(p, [a], { format: 'redmine', includeDone: true }).split('\r\n')[1].endsWith(',40')).toBe(true)
    expect(sortByField([a, b], { by: 'progress', desc: true }).map((t) => t.title)).toEqual(['b', 'a'])
  })
})

describe('the bulk edit', () => {
  it('writes only the items given, never the title or the description', () => {
    const t = newTask({ title: '件名', note: '説明', assignee: '田中', hours: 3, fields: { f1: '設計', f2: '1.0' } })
    const n = applyBulk(t, { status: 'doing', progress: 40 })
    expect([n.status, n.progress, n.assignee, n.hours, n.title, n.note]).toEqual(['doing', 40, '田中', 3, '件名', '説明'])
    expect(n.fields).toEqual(t.fields)
  })
  it('clears what is given empty', () => {
    const t = newTask({ assignee: '田中', hours: 3, priority: 'high', start: '2026-01-01', fields: { f1: '設計', f2: '1.0' } })
    const n = applyBulk(t, { assignee: '', hours: null, priority: '', start: '', fields: { f1: '', f2: '2.0' } })
    expect([n.assignee, n.hours, n.priority, n.start]).toEqual(['', null, '', ''])
    expect(n.fields).toEqual({ f2: '2.0' })
  })
})

describe('many tasks at once', () => {
  it('deletes and patches in one pass, and drops the list when none is left', () => {
    const ts = Array.from({ length: 6000 }, (_, i) => newTask({ title: `t${i}` }))
    const p = { ...newProject('P'), tasks: ts }
    const ids = new Set(ts.slice(0, 5000).map((t) => t.id))
    const started = performance.now()
    const left = withoutTasks(p, ids)
    const patched = withTasksPatched(p, ids, { status: 'done', fields: { f1: 'x' } })
    expect(performance.now() - started).toBeLessThan(1000)
    expect(left.tasks).toHaveLength(1000)
    expect(patched.tasks!.filter((t) => t.status === 'done')).toHaveLength(5000)
    expect(patched.tasks![5500].status).toBe('todo')
    expect(withoutTasks(p, new Set(ts.map((t) => t.id))).tasks).toBeUndefined()
  })
})

describe('the unit of the effort', () => {
  it('shows the hours in person-hours, days (8h) or months (160h) and takes them back', () => {
    expect(formatHours(12)).toBe('12人時')
    expect(formatHours(12, 'd')).toBe('1.5人日')
    expect(formatHours(240, 'm')).toBe('1.5人月')
    expect(hoursToUnit(20, 'd')).toBe(2.5)
    expect(hoursFromUnit(2.5, 'd')).toBe(20)
    expect(hoursFromUnit(0.1, 'm')).toBe(16)
  })
  it('is read from the task list diagram, hours when none', () => {
    const { project } = ensureTasklist(newProject('P'))
    expect(hoursUnitOf(project)).toBe('h')
    const set = { ...project, diagrams: project.diagrams.map((d) => (d.type === 'tasklist' ? { ...d, hoursUnit: 'd' as const } : d)) }
    expect(hoursUnitOf(set)).toBe('d')
    expect(normalizeTasklist({ hoursUnit: 'm' }, { id: 'x', name: 'n' }).hoursUnit).toBe('m')
    expect(normalizeTasklist({ hoursUnit: 'y' }, { id: 'x', name: 'n' }).hoursUnit).toBeUndefined()
  })
  it('turns the figures of the list into the unit', () => {
    const t = newTask({ hours: 16 })
    expect(taskStats([t], [], 'd').find((x) => x.label === '合計工数')?.value).toBe('2人日')
  })
})

describe('the hours of a person-day', () => {
  it('moves the day and the month (20 days) with it', () => {
    expect(formatHours(15, 'd', 7.5)).toBe('2人日')
    expect(formatHours(150, 'm', 7.5)).toBe('1人月')
    expect(hoursToUnit(15, 'd', 7.5)).toBe(2)
    expect(hoursFromUnit(2, 'd', 7.5)).toBe(15)
    expect(formatHours(12, 'h', 7.5)).toBe('12人時')
    expect(taskStats([newTask({ hours: 15 })], [], 'd', 7.5).find((x) => x.label === '合計工数')?.value).toBe('2人日')
  })
  it('is read from the diagram, 8 when not given or out of range', () => {
    const { project } = ensureTasklist(newProject('P'))
    const of = (v: unknown) => hoursPerDayOf({ ...project, diagrams: project.diagrams.map((d) => (d.type === 'tasklist' ? ({ ...d, hoursPerDay: v } as typeof d) : d)) })
    expect(hoursPerDayOf(project)).toBe(8)
    expect(of(7.5)).toBe(7.5)
    expect(of(0)).toBe(8)
    expect(of(30)).toBe(8)
    expect(of('x')).toBe(8)
    expect(normalizeTasklist({ hoursPerDay: 7.5 }, { id: 'x', name: 'n' }).hoursPerDay).toBe(7.5)
    expect(normalizeTasklist({ hoursPerDay: 8 }, { id: 'x', name: 'n' }).hoursPerDay).toBeUndefined()
    expect(normalizeTasklist({ hoursPerDay: 99 }, { id: 'x', name: 'n' }).hoursPerDay).toBeUndefined()
  })
})
