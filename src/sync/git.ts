import { mergeProjects, type Choice, type Conflict } from '../diff/projectMerge'
import type { Project } from '../types'

// The git-like side of keeping a project on the server, as plain functions (storage is in ./commits.ts).
// The open project is the working copy. A commit is a named copy of it kept in this browser; a push sends the newest commit to the server; a pull takes what the
// server has in, merging it with the working copy by the state both started from (the base: what the server had when this browser last pushed or pulled).

export interface Commit {
  id: string
  projectId: string
  message: string
  at: number
  parent: string | null
  project: Project
}
// What the server had at `rev` when this browser last pushed or pulled; `at` is the time of that, so the commits made after it are the ones not pushed.
export interface Base {
  projectId: string
  rev: number
  project: Project
  at: number
}

export const KEEP_COMMITS = 50

// `updatedAt` changes with every save, so it is not a change.
const strip = (p: Project) => {
  const { updatedAt: _u, ...rest } = p
  return rest
}
export const changed = (a: Project, b: Project): boolean => a !== b && JSON.stringify(strip(a)) !== JSON.stringify(strip(b))

// What the working copy is compared with to know it has changes not committed: the newest commit, or the base when that is newer (the server's was taken in since).
// `commits` are newest first.
export function reference(commits: Commit[], base: Base | null): Project | null {
  const head = commits[0]
  if (head && (!base || head.at >= base.at)) return head.project
  return base?.project ?? null
}

export function gitState(working: Project, commits: Commit[], base: Base | null): { dirty: boolean; ahead: number } {
  const ref = reference(commits, base)
  return { dirty: ref ? changed(working, ref) : false, ahead: base ? commits.filter((c) => c.at > base.at).length : commits.length }
}

// Whether the server's newer changes may be taken in without asking: nothing was changed here since the last push or pull, and no commit is waiting to be pushed
// (taking the server's project in would drop it). Anything else is left to Pull, which merges.
export const canFollow = (working: Project, commits: Commit[], base: Base | null): boolean => {
  if (!base) return false
  const s = gitState(working, commits, base)
  return !s.dirty && s.ahead === 0
}

export const keepNewest = (commits: Commit[], limit = KEEP_COMMITS): { keep: Commit[]; drop: Commit[] } => {
  const sorted = [...commits].sort((a, b) => b.at - a.at)
  return { keep: sorted.slice(0, limit), drop: sorted.slice(limit) }
}

export type PullPlan =
  | { kind: 'same' }
  // The server's was not read before (no base): the person chooses which to keep.
  | { kind: 'nobase' }
  // Nothing was changed here since the base: the server's project is taken as it is.
  | { kind: 'take'; project: Project }
  | { kind: 'merge'; merged: Project; conflicts: Conflict[] }

export function planPull(o: { working: Project; base: Base | null; theirs: Project; theirRev: number; linkRev: number; choices?: Record<string, Choice> }): PullPlan {
  if (o.theirRev === o.linkRev) return { kind: 'same' }
  if (!o.base) return { kind: 'nobase' }
  if (!changed(o.working, o.base.project)) return { kind: 'take', project: o.theirs }
  const { merged, conflicts } = mergeProjects(o.base.project, o.working, o.theirs, o.choices)
  return { kind: 'merge', merged, conflicts }
}
