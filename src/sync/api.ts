import { migrate } from '../project'
import type { Project } from '../types'
import { diffDocs, splitDocs, type DocRow } from '../docs/split'

// The client of the WebUML server (see server/README.md). Nothing here runs until a server is set up in the app.

export interface Server {
  url: string
  token: string
  email: string
  name: string
  admin: boolean
}
// Signing in before the mailed code was entered is refused with this (and the server sends a new code).
export const isUnverified = (e: unknown) => e instanceof ApiError && e.status === 403 && (e.code === 'unverified' || /not verified/.test(e.message))
export interface ApiToken {
  id: string
  name: string
  scope: 'read' | 'write'
  created_at: string
  used_at: string | null
}
// A named snapshot of a project: the whole design at a time ('auto' ones are kept just before a rollback).
export interface Snapshot {
  id: string
  label: string
  note: string
  rev: number
  auto: boolean
  createdAt: string
  createdBy: string | null
}
// A branch is a project cut from another (its parent); merging brings what changed on one into the other.
export interface BranchInfo {
  id: string
  name: string
  parentId: string | null
}
export interface MergeConflict {
  path: string
  title: string
  area: string
  base: string
  ours: string
  theirs: string
}
export interface MergeView {
  direction: 'back' | 'pull'
  sourceName: string
  targetName: string
  conflicts: MergeConflict[]
  markdown: string
  rev?: number
}
export interface Member {
  id: string
  email: string
  name: string
  alias: string
  role: Role
}
export interface OpenInvitation {
  code: string
  email: string
  role: Role
  expires_at: string
}
export type Role = 'owner' | 'editor' | 'viewer'
export interface RemoteProject {
  id: string
  name: string
  rev: number
  role: Role
  owner: string
  diagrams: number
  updatedAt: string
  parentId?: string | null
}

// `status` 0: the server could not be reached; 409: someone saved first (`rev` is the server's). `code`: why, as the server names it (bad_code, unverified ...), for the message in the person's language.
export class ApiError extends Error {
  status: number
  rev?: number
  code?: string
  constructor(status: number, message: string, rev?: number, code?: string) {
    super(message)
    this.status = status
    this.rev = rev
    this.code = code
  }
}

type Fetch = typeof fetch
export const cleanUrl = (u: string) =>
  u
    .trim()
    .replace(/\/+$/, '')
    .replace(/\/api$/, '')

async function call<T>(f: Fetch, s: { url: string; token?: string }, method: string, path: string, o: { body?: unknown; rev?: number } = {}): Promise<{ data: T; rev?: number }> {
  const headers: Record<string, string> = {}
  if (s.token) headers.Authorization = `Bearer ${s.token}`
  if (o.body !== undefined) headers['Content-Type'] = 'application/json'
  if (o.rev !== undefined) headers['If-Match'] = `"${o.rev}"`
  let res: Response
  try {
    res = await f(`${cleanUrl(s.url)}/api${path}`, { method, headers, body: o.body === undefined ? undefined : JSON.stringify(o.body) })
  } catch {
    throw new ApiError(0, 'network')
  }
  const text = await res.text()
  let json: any = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    /* not JSON */
  }
  if (!res.ok) throw new ApiError(res.status, json?.error ?? `HTTP ${res.status}`, typeof json?.rev === 'number' ? json.rev : undefined, typeof json?.code === 'string' ? json.code : undefined)
  return { data: json as T, rev: Number(res.headers.get('etag')?.replaceAll('"', '')) || undefined }
}

export function client(f: Fetch = (...a) => fetch(...a)) {
  return {
    async login(url: string, email: string, password: string): Promise<Server> {
      const { data } = await call<any>(f, { url }, 'POST', '/auth/login', { body: { email, password, device: 'WebUML' } })
      return { url: cleanUrl(url), token: data.token, email: data.user.email, name: data.user.name, admin: data.user.admin }
    },
    async verify(url: string, email: string, code: string): Promise<Server> {
      const { data } = await call<any>(f, { url }, 'POST', '/auth/verify', { body: { email, code: code.trim(), device: 'WebUML' } })
      return { url: cleanUrl(url), token: data.token, email: data.user.email, name: data.user.name, admin: data.user.admin }
    },
    async resend(url: string, email: string): Promise<void> {
      await call<any>(f, { url }, 'POST', '/auth/resend', { body: { email } })
    },
    async snapshots(s: Server, projectId: string): Promise<Snapshot[]> {
      return (await call<Snapshot[]>(f, s, 'GET', `/projects/${encodeURIComponent(projectId)}/snapshots`)).data
    },
    async saveSnapshot(s: Server, projectId: string, label: string, note: string): Promise<Snapshot> {
      return (await call<Snapshot>(f, s, 'POST', `/projects/${encodeURIComponent(projectId)}/snapshots`, { body: { label, note } })).data
    },
    async deleteSnapshot(s: Server, projectId: string, id: string): Promise<void> {
      await call<any>(f, s, 'DELETE', `/projects/${encodeURIComponent(projectId)}/snapshots/${encodeURIComponent(id)}`)
    },
    // What changed between a snapshot and now (or two snapshots): Markdown, to read and to hand to an AI.
    async diff(s: Server, projectId: string, from: string, to = 'current'): Promise<{ from: string; to: string; markdown: string; changes: unknown[] }> {
      return (
        await call<{ from: string; to: string; markdown: string; changes: unknown[] }>(
          f,
          s,
          'GET',
          `/projects/${encodeURIComponent(projectId)}/diff?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,
        )
      ).data
    },
    // Goes back to a snapshot (the state before is kept as an automatic snapshot). Returns the new rev.
    async restoreSnapshot(s: Server, projectId: string, id: string): Promise<number> {
      const now = await call<any>(f, s, 'GET', `/projects/${encodeURIComponent(projectId)}`)
      const rev = (now.data as { rev: number }).rev
      return (await call<{ rev: number }>(f, s, 'POST', `/projects/${encodeURIComponent(projectId)}/snapshots/${encodeURIComponent(id)}/restore`, { rev })).data.rev
    },
    async branches(s: Server, id: string): Promise<{ parent: BranchInfo | null; children: BranchInfo[] }> {
      return (await call<{ parent: BranchInfo | null; children: BranchInfo[] }>(f, s, 'GET', `/projects/${encodeURIComponent(id)}/branches`)).data
    },
    async createBranch(s: Server, id: string, name: string): Promise<string> {
      return (await call<{ id: string }>(f, s, 'POST', `/projects/${encodeURIComponent(id)}/branches`, { body: { name } })).data.id
    },
    // Merges `source` into `into` (a branch and its parent). `apply: false` only shows what would happen; conflicts not in `choices` stop the merge (ApiError 409 with them).
    async merge(s: Server, source: string, into: string, o: { apply: boolean; choices?: Record<string, 'ours' | 'theirs'> }): Promise<MergeView> {
      let rev: number | undefined
      if (o.apply) rev = ((await call<{ rev: number }>(f, s, 'GET', `/projects/${encodeURIComponent(into)}`)).data as { rev: number }).rev
      return (await call<MergeView>(f, s, 'POST', `/projects/${encodeURIComponent(source)}/merge`, { body: { into, choices: o.choices ?? {}, dryRun: !o.apply }, rev })).data
    },
    // Deletes the project on the server (the owner only). The copy in this browser stays.
    async deleteProject(s: Server, id: string): Promise<void> {
      await call<any>(f, s, 'DELETE', `/projects/${encodeURIComponent(id)}`)
    },
    // The owner invites a person: a code is made for the project and mailed to the address.
    async invite(s: Server, projectId: string, email: string, role: 'editor' | 'viewer'): Promise<void> {
      await call<any>(f, s, 'POST', `/projects/${encodeURIComponent(projectId)}/invitations`, { body: { email, role } })
    },
    // Managing the members of a project (the owner): list, change the role / alias, remove; and the invitations still open.
    async members(s: Server, id: string): Promise<Member[]> {
      return (await call<Member[]>(f, s, 'GET', `/projects/${encodeURIComponent(id)}/members`)).data
    },
    async setMember(s: Server, id: string, userId: string, change: { role?: 'editor' | 'viewer'; alias?: string }): Promise<void> {
      await call<any>(f, s, 'PATCH', `/projects/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`, { body: change })
    },
    async removeMember(s: Server, id: string, userId: string): Promise<void> {
      await call<any>(f, s, 'DELETE', `/projects/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`)
    },
    async invitations(s: Server, id: string): Promise<OpenInvitation[]> {
      return (await call<OpenInvitation[]>(f, s, 'GET', `/projects/${encodeURIComponent(id)}/invitations`)).data
    },
    async cancelInvitation(s: Server, id: string, code: string): Promise<void> {
      await call<any>(f, s, 'DELETE', `/projects/${encodeURIComponent(id)}/invitations/${encodeURIComponent(code)}`)
    },
    // A person with an account joins the project of an invitation code.
    async accept(s: Server, code: string): Promise<{ id: string; role: Role }> {
      return (await call<{ id: string; role: Role }>(f, s, 'POST', '/invitations/accept', { body: { code: code.trim() } })).data
    },
    // Personal API tokens (an AI app reaches the projects through the MCP endpoint with one): the token itself is told only when it is made.
    async tokens(s: Server): Promise<ApiToken[]> {
      return (await call<ApiToken[]>(f, s, 'GET', '/tokens')).data
    },
    async createToken(s: Server, name: string, scope: 'read' | 'write'): Promise<{ id: string; token: string }> {
      return (await call<{ id: string; token: string }>(f, s, 'POST', '/tokens', { body: { name, scope } })).data
    },
    async deleteToken(s: Server, id: string): Promise<void> {
      await call<any>(f, s, 'DELETE', `/tokens/${encodeURIComponent(id)}`)
    },
    logout: (s: Server) => call(f, s, 'POST', '/auth/logout').then(() => {}),
    // Tells the server which project this app has open (null: none), so that changes made through MCP go only to it.
    async open(s: Server, projectId: string | null): Promise<void> {
      await call(f, s, 'PUT', '/presence', { body: { projectId } })
    },
    async projects(s: Server): Promise<RemoteProject[]> {
      return (await call<RemoteProject[]>(f, s, 'GET', '/projects')).data
    },
    async get(s: Server, id: string): Promise<{ project: Project; rev: number; role: Role }> {
      const { data } = await call<{ project: Record<string, any>; rev: number; role: Role }>(f, s, 'GET', `/projects/${encodeURIComponent(id)}`)
      return { project: migrate(data.project), rev: data.rev, role: data.role }
    },
    // The project without its Markdown, and the texts that changed after `since` (a rev the caller has).
    async changes(s: Server, id: string, since: number): Promise<{ core: Project; rev: number; role: Role; docs: { upserts: DocRow[]; deletes: Pick<DocRow, 'diagramId' | 'objectId'>[] } }> {
      const { data } = await call<{ project: Record<string, any>; rev: number; role: Role; docs: { upserts: DocRow[]; deletes: Pick<DocRow, 'diagramId' | 'objectId'>[] } }>(
        f,
        s,
        'GET',
        `/projects/${encodeURIComponent(id)}/changes?since=${since}`,
      )
      return { core: migrate(data.project), rev: data.rev, role: data.role, docs: data.docs }
    },
    async create(s: Server, p: Project): Promise<number> {
      return (await call<{ rev: number }>(f, s, 'POST', '/projects', { body: p })).data.rev
    },
    // `stored`: the Markdown rows the server has now, when known: then only the rows that changed are sent (the rest of the project goes as it is).
    async save(s: Server, p: Project, rev: number, stored?: DocRow[]): Promise<number> {
      let body: unknown = p
      if (stored) {
        const { core, rows } = splitDocs(p)
        body = { core, docs: diffDocs(stored, rows) }
      }
      return (await call<{ rev: number }>(f, s, 'PUT', `/projects/${encodeURIComponent(p.id)}`, { body, rev })).data.rev
    },
  }
}
export type Client = ReturnType<typeof client>
