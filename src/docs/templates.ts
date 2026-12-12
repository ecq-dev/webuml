import { tr } from '../i18n'
import type { Diagram, Project } from '../types'
import { DIAGRAM_DOC } from './normalize'

// The outline shown when the detailed design of an object is opened for the first time: headings for a person to fill in, by what the object is.
// It is only a starting text: until something is written, nothing is saved.

export type DocKind = 'diagram' | 'class' | 'table' | 'actor' | 'state' | 'action' | 'component' | 'task' | 'generic'

const h = (...titles: string[]) => titles.map((t) => `## ${t}\n`).join('\n')

const TEMPLATES: Record<DocKind, () => string> = {
  diagram: () => h(tr('概要'), tr('目的'), tr('前提・スコープ'), tr('備考')),
  class: () => h(tr('概要'), tr('責務'), tr('属性の補足'), tr('操作(メソッド)の仕様'), tr('制約・業務ルール'), tr('備考')),
  table: () => h(tr('概要(用途)'), tr('主なカラムの補足'), tr('業務ルール・制約'), tr('データ量・運用'), tr('備考')),
  actor: () => h(tr('概要'), tr('役割・権限'), tr('備考')),
  state: () => h(tr('概要'), tr('この状態に入る条件'), tr('この状態での処理'), tr('遷移の条件'), tr('備考')),
  action: () => h(tr('概要'), tr('入力'), tr('処理内容'), tr('出力'), tr('例外・エラー'), tr('備考')),
  component: () => h(tr('概要'), tr('提供するインターフェース'), tr('依存するもの'), tr('備考')),
  task: () => h(tr('やること'), tr('完了条件'), tr('進め方・メモ'), tr('備考')),
  generic: () => h(tr('概要'), tr('詳細'), tr('備考')),
}

export const templateOf = (kind: DocKind) => TEMPLATES[kind]()

// What kind of object an id is, for choosing its outline.
export function docKindOf(project: Pick<Project, 'entities' | 'actors'>, d: Diagram, id: string): DocKind {
  if (id === DIAGRAM_DOC) return 'diagram'
  if (d.type === 'tasklist') return 'task'
  if (project.actors?.some((a) => a.id === id)) return 'actor'
  if (project.entities?.some((e) => e.id === id)) return 'table'
  if (d.type === 'class' && d.classes.some((c) => c.id === id)) return 'class'
  if (d.type === 'state' && d.states.some((s) => s.id === id)) return 'state'
  if (d.type === 'activity' && d.nodes.some((n) => n.id === id)) return 'action'
  if (d.type === 'component') return 'component'
  return 'generic'
}
