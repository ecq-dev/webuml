import { newColumn, newErDiagram } from './diagrams/er/model'
import { newProject } from './project'
import { tr } from './i18n'
import type { Column, Entity, EntityKind, Project } from './types'
import { uid } from './util'

// The sample project shown on first start.

export function sampleProject(): Project {
  const col = (l: string, p: string, type: string, o: Partial<Column> = {}) =>
    newColumn({ logicalName: l, physicalName: p, type, ...o })
  const id = () => col('ID', 'id', 'BIGINT', { pk: true, notNull: true })
  const ent = (kind: EntityKind, l: string, p: string, columns: Column[]): Entity => ({
    id: uid(),
    kind,
    logicalName: l,
    physicalName: p,
    categoryId: null,
    comment: '',
    columns,
  })
  const users = ent('table', tr('ユーザー'), 'users', [id(), col(tr('名前'), 'name', 'VARCHAR(255)', { notNull: true }), col(tr('メール'), 'email', 'VARCHAR(255)', { notNull: true })])
  const posts = ent('table', tr('投稿'), 'posts', [
    id(),
    col(tr('ユーザーID'), 'user_id', 'BIGINT', { fk: true, notNull: true }),
    col(tr('タイトル'), 'title', 'VARCHAR(255)', { notNull: true }),
    col(tr('本文'), 'body', 'TEXT'),
  ])
  const comments = ent('table', tr('コメント'), 'comments', [
    id(),
    col(tr('投稿ID'), 'post_id', 'BIGINT', { fk: true, notNull: true }),
    col(tr('ユーザーID'), 'user_id', 'BIGINT', { fk: true, notNull: true }),
    col(tr('本文'), 'body', 'TEXT', { notNull: true }),
  ])
  const summary = ent('view', tr('投稿サマリ'), 'v_post_summary', [
    col(tr('投稿ID'), 'post_id', 'BIGINT'),
    col(tr('タイトル'), 'title', 'VARCHAR(255)'),
    col(tr('コメント数'), 'comment_count', 'INT'),
  ])
  const at = (e: Entity, x: number, y: number) => ({ entityId: e.id, x, y })
  return {
    ...newProject('サンプル: ブログ'),
    entities: [users, posts, comments, summary],
    diagrams: [
      {
        ...newErDiagram(tr('ER図1')),
        placements: [at(users, 60, 60), at(posts, 420, 36), at(comments, 420, 300), at(summary, 780, 36)],
        relations: [
          { id: uid(), from: users.id, to: posts.id, type: '1-n', label: '' },
          { id: uid(), from: posts.id, to: comments.id, type: '1-n', label: '' },
          { id: uid(), from: users.id, to: comments.id, type: '1-n', label: '' },
        ],
      },
    ],
  }
}
