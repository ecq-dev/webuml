import { deleteChatsOf } from '../ai/history'
import { deleteProject, getProject, putProject } from '../db'
import { diffToMarkdown } from '../diff/projectDiff'
import { mergeProjects, type Choice, type Conflict } from '../diff/projectMerge'
import { tr } from '../i18n'
import type { Project } from '../types'
import { uid } from '../util'
import { addCommit, deleteBase, deleteCommits, getBase, putBase } from './commits'
import type { Commit } from './git'

// Branches of a project kept only in this browser (a project on the server has its branches on the server, see ./BranchBar.tsx).
// A branch is a project of its own, cut from another (its parent); it is not listed in the project panel, the branch panel shows it.
// What the two had in common when they were cut or last merged (the merge base) is kept apart from the commits, under the key `lb:<branch id>`.
const KEY = 'webuml:lbranch:'
const baseKey = (branchId: string) => `lb:${branchId}`

export const getParent = (id: string): string | null => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY + id) ?? 'null')
    return v && typeof v.parent === 'string' ? v.parent : null
  } catch {
    return null
  }
}
const setParent = (id: string, parent: string | null) => {
  try {
    if (parent === null) localStorage.removeItem(KEY + id)
    else localStorage.setItem(KEY + id, JSON.stringify({ parent }))
  } catch {
    /* storage unavailable */
  }
}
export const isLocalBranch = (id: string): boolean => getParent(id) !== null

// Every branch of this browser, as { branch id: parent id }.
export function parentMap(): Record<string, string> {
  const out: Record<string, string> = {}
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k?.startsWith(KEY)) {
        const id = k.slice(KEY.length)
        const parent = getParent(id)
        if (parent) out[id] = parent
      }
    }
  } catch {
    /* storage unavailable */
  }
  return out
}
export const hasBranches = (id: string): boolean => Object.values(parentMap()).includes(id)

// Cuts a branch from `parent` (a copy with its own id and name).
export async function cutBranch(parent: Project, name: string): Promise<Project> {
  const now = Date.now()
  const p: Project = { ...parent, id: uid(), name, createdAt: now, updatedAt: now }
  await putProject(p)
  setParent(p.id, parent.id)
  await putBase({ projectId: baseKey(p.id), rev: 0, project: parent, at: now })
  return p
}

export interface MergeView {
  markdown: string
  conflicts: Conflict[]
  merged: Project
}
// The branch of the two (the merge base is kept under it).
const branchOf = (source: Project, target: Project) => (getParent(source.id) === target.id ? source.id : target.id)

// What merging `source` into `target` gives; what both changed differently stays the target's until `choices` settle it.
export async function planMerge(source: Project, target: Project, choices: Record<string, Choice> = {}): Promise<MergeView> {
  const base = (await getBase(baseKey(branchOf(source, target))))?.project
  if (!base) throw new Error(tr('ブランチの元の状態が見つかりません'))
  const r = mergeProjects(base, target, source, choices)
  return { markdown: diffToMarkdown(target, r.merged), conflicts: r.conflicts, merged: r.merged }
}

// Merges and keeps the result: the target becomes it, and what the two have in common is now the source as it was merged.
export async function applyMerge(source: Project, target: Project, choices: Record<string, Choice>): Promise<Project> {
  const view = await planMerge(source, target, choices)
  if (view.conflicts.length) throw new Error(tr('選んでいない物があります'))
  const now = Date.now()
  const merged = { ...view.merged, updatedAt: now }
  await putProject(merged)
  await putBase({ projectId: baseKey(branchOf(source, target)), rev: 0, project: source, at: now })
  return merged
}
export const mergeCommit = (target: Project, source: Project, parent: string | null): Commit => ({
  id: uid(),
  projectId: target.id,
  message: tr('マージ: 「{from}」を取り込み', { from: source.name }),
  at: Date.now(),
  parent,
  project: target,
})
export const keepCommit = (c: Commit) => addCommit(c)

// Deletes a branch of this browser (one that has branches of its own is kept: delete those first).
export async function removeBranch(id: string): Promise<void> {
  if (hasBranches(id)) throw new Error(tr('このブランチから切り出したブランチがあります。先に、そちらを削除してください'))
  await deleteProject(id)
  deleteChatsOf(id)
  await deleteCommits(id)
  await deleteBase(baseKey(id))
  setParent(id, null)
}

export const readProject = getProject
