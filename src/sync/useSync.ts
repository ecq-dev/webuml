import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { putProject } from '../db'
import type { Choice, Conflict } from '../diff/projectMerge'
import { applyDocs, joinDocs, splitDocs, type DocRow } from '../docs/split'
import { tr } from '../i18n'
import type { Project } from '../types'
import { uid } from '../util'
import { ApiError, client, type RemoteProject, type Role, type Server } from './api'
import { addCommit, getBase, listCommits, putBase } from './commits'
import { canFollow, gitState, planPull, reference, type Base, type Commit } from './git'
import { applyMerge, cutBranch, getParent, keepCommit, mergeCommit, planMerge, readProject, removeBranch } from './localBranches'
import { getLink, getServer, onSyncChange, setLink, setServer } from './store'

// The open project and the server, when a server is set up and the project is kept there. The project stays in this browser as always.
// It is kept in step by hand, as with git (see ./git.ts): commit (a named copy, in this browser), push (sends the newest commit) and pull (takes the server's changes in,
// merging them with the open project). A save names the rev it was made from, so a change made by someone else is never overwritten without being asked.
// With AUTO_SYNC on, it is the old way: a change is sent after a short pause, and the server's changes are looked for every half minute.
export type Phase = 'idle' | 'syncing' | 'conflict' | 'offline' | 'signedout' | 'error'
export type SyncStatus = 'off' | Phase | 'readonly'

// Off: changes are sent and taken in only when asked (commit / push / pull).
const AUTO_SYNC = false
const PUSH_DELAY = 1500
const PULL_EVERY = 30_000

export function useSync(project: Project, ready: boolean, load: (p: Project, keepView?: boolean) => void) {
  const api = useMemo(() => client(), [])
  const [tick, setTick] = useState(0)
  const [phase, setPhaseState] = useState<Phase>('idle')
  const [error, setError] = useState('')
  const phaseRef = useRef<Phase>('idle')
  const setPhase = (p: Phase, message = '') => {
    phaseRef.current = p
    setPhaseState(p)
    setError(message)
  }
  const latest = useRef(project)
  const sent = useRef(project) // the state last known to be on the server (or just read from it)
  const sentDocs = useRef<DocRow[] | null>(null) // its Markdown rows (null: not known, the whole project is sent)
  const busy = useRef(false)
  // The commits (newest first) and the base of the open project, and what follows from them.
  const [commits, setCommits] = useState<Commit[]>([])
  const [base, setBaseState] = useState<Base | null>(null)
  const [gitReady, setGitReady] = useState(false)
  const [behind, setBehind] = useState(false)
  const [dirty, setDirty] = useState(false)
  const gitRef = useRef<{ commits: Commit[]; base: Base | null; id: string }>({ commits: [], base: null, id: '' })
  const setGit = (c: Commit[], b: Base | null) => {
    gitRef.current = { ...gitRef.current, commits: c, base: b }
    setCommits(c)
    setBaseState(b)
  }
  const loader = useRef(load)
  useEffect(() => {
    latest.current = project
    loader.current = load
  })
  useEffect(() => onSyncChange(() => setTick((n) => n + 1)), [])
  useEffect(() => {
    let alive = true
    setGitReady(false)
    setBehind(false)
    gitRef.current = { commits: [], base: null, id: '' }
    Promise.all([listCommits(project.id), getBase(project.id)]).then(([c, b]) => {
      if (!alive) return
      gitRef.current = { commits: c, base: b, id: project.id }
      setCommits(c)
      setBaseState(b)
      setGitReady(true)
    })
    return () => {
      alive = false
    }
  }, [project.id])

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const server = useMemo(getServer, [tick])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const link = useMemo(() => getLink(project.id), [project.id, tick])
  const on = !!server && !!link
  // Whether the open project has changes not committed (compared a moment after the last edit: it looks at the whole project).
  useEffect(() => {
    if (!gitReady) return setDirty(false)
    const t = setTimeout(() => setDirty(gitState(project, commits, base).dirty), 300)
    return () => clearTimeout(t)
  }, [project, commits, base, gitReady])
  // Commits not pushed: only a project kept on the server has them.
  const ahead = useMemo(() => (!link ? 0 : base ? commits.filter((c) => c.at > base.at).length : commits.length), [commits, base, link])
  // A project that is only in this browser has nothing to compare with before its first commit: its state when it is opened is the first.
  useEffect(() => {
    if (!ready || !gitReady || link || commits.length || base || gitRef.current.id !== project.id) return
    addCommitNow(tr('初期状態'), latest.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, gitReady, link, commits.length, base, project.id])

  // Opening another project: what is open now is what the server has (or will be asked about) — nothing to send.
  useEffect(() => {
    sent.current = project
    sentDocs.current = null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id])
  useEffect(() => {
    setPhase('idle')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [server?.token, project.id])

  const fail = (e: unknown) => {
    const err = e instanceof ApiError ? e : new ApiError(-1, e instanceof Error ? e.message : String(e))
    if (err.status === 409) setPhase('conflict')
    else if (err.status === 401) setPhase('signedout')
    else if (err.status === 0) setPhase('offline')
    else setPhase('error', err.message)
  }

  const autoPush = useCallback(async () => {
    const p = latest.current
    const s = getServer()
    const l = getLink(p.id)
    if (!s || !l || l.role === 'viewer' || busy.current || p === sent.current) return
    busy.current = true
    setPhase('syncing')
    try {
      const rev = await api.save(s, p, l.rev, sentDocs.current ?? undefined)
      sent.current = p
      sentDocs.current = splitDocs(p).rows
      setLink(p.id, { ...l, rev })
      setPhase('idle')
    } catch (e) {
      fail(e)
    } finally {
      busy.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api])

  useEffect(() => {
    if (!AUTO_SYNC || !ready || !on || link!.role === 'viewer' || project === sent.current) return
    if (phase === 'conflict' || phase === 'signedout' || phase === 'error') return
    const t = setTimeout(autoPush, PUSH_DELAY)
    return () => clearTimeout(t)
  }, [project, ready, on, link, phase, autoPush])

  // Takes the server's snapshot as the open project (what was changed here and not sent is dropped).
  // The server's project: when the Markdown the server had at the rev of the last sync is known, only the texts that changed since are fetched; otherwise all of it.
  const take = async (s: Server, id: string): Promise<{ project: Project; rev: number; role: Role }> => {
    const l = getLink(id)
    if (sentDocs.current && l) {
      try {
        const r = await api.changes(s, id, l.rev)
        return { project: joinDocs(r.core, applyDocs(sentDocs.current, r.docs)), rev: r.rev, role: r.role }
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 0)) throw e
      }
    }
    return api.get(s, id)
  }
  const adopt = useCallback(async () => {
    const s = getServer()
    const id = latest.current.id
    if (!s) return
    busy.current = true
    try {
      const r = await take(s, id)
      await putProject(r.project)
      sent.current = r.project
      sentDocs.current = splitDocs(r.project).rows
      setLink(id, { rev: r.rev, role: r.role })
      await saveBase({ projectId: id, rev: r.rev, project: r.project, at: Date.now() })
      setBehind(false)
      loader.current(r.project, true)
      setPhase('idle')
    } catch (e) {
      fail(e)
    } finally {
      busy.current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api])

  const autoPull = useCallback(async () => {
    const s = getServer()
    const p = latest.current
    const l = getLink(p.id)
    if (!s || !l || busy.current) return
    try {
      const r = (await api.projects(s)).find((x) => x.id === p.id)
      if (!r) return setPhase('error', tr('サーバーにこのプロジェクトがありません(削除されたか、共有が外されました)'))
      if (r.role !== l.role) setLink(p.id, { ...l, role: r.role })
      if (r.rev > l.rev) {
        if (p === sent.current && latest.current === p) await adopt()
        else setPhase('conflict')
      } else if (phaseRef.current === 'offline' || phaseRef.current === 'error') setPhase('idle')
    } catch (e) {
      fail(e)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, adopt])

  // Whether the server is ahead (only its rev is looked at, nothing is taken in); a base is made for a project that was kept there before commits existed.
  const check = useCallback(async () => {
    const s = getServer()
    const p = latest.current
    const l = getLink(p.id)
    if (!s || !l || busy.current) return
    try {
      const r = (await api.projects(s)).find((x) => x.id === p.id)
      if (!r) return setPhase('error', tr('サーバーにこのプロジェクトがありません(削除されたか、共有が外されました)'))
      if (r.role !== l.role) setLink(p.id, { ...l, role: r.role })
      setBehind(r.rev > l.rev)
      if (!gitRef.current.base && gitRef.current.id === p.id && r.rev === l.rev) await saveBase({ projectId: p.id, rev: r.rev, project: p, at: Date.now() })
      if (phaseRef.current === 'offline' || phaseRef.current === 'error') setPhase('idle')
    } catch (e) {
      fail(e)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api])

  // The server moved ahead (an AI that writes through MCP, someone else): when nothing was changed here and no commit waits to be pushed, it is taken in without being asked.
  // Otherwise the person is told it is ahead, and Pull merges.
  const follow = useCallback(async () => {
    const p = latest.current
    if (busy.current || phaseRef.current !== 'idle' || !getLink(p.id) || !canFollow(p, gitRef.current.commits, gitRef.current.base)) return
    await adopt()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adopt])
  useEffect(() => {
    if (behind && ready && on && gitReady) follow()
  }, [behind, dirty, ahead, ready, on, gitReady, follow])

  useEffect(() => {
    if (!ready || !on || !gitReady) return
    check()
    // The server is told which project is open (MCP changes are accepted only for it), and its rev is looked at, every half minute while the page is shown (see `follow`).
    const s = getServer()
    const id = project.id
    const tell = (open: boolean) => {
      if (s) api.open(s, open ? id : null).catch(() => {})
    }
    tell(document.visibilityState === 'visible')
    const iv = AUTO_SYNC
      ? setInterval(autoPull, PULL_EVERY)
      : setInterval(() => {
          if (document.visibilityState !== 'visible') return
          tell(true)
          check()
        }, PULL_EVERY)
    const vis = () => {
      tell(document.visibilityState === 'visible')
      if (document.visibilityState === 'visible') AUTO_SYNC ? autoPull() : check()
    }
    document.addEventListener('visibilitychange', vis)
    window.addEventListener('pagehide', () => tell(false))
    return () => {
      if (iv) clearInterval(iv)
      document.removeEventListener('visibilitychange', vis)
      tell(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, on, gitReady, project.id, server?.token, check, autoPull])

  const saveBase = async (b: Base) => {
    await putBase(b)
    setGit(gitRef.current.commits, b)
  }
  const addCommitNow = async (message: string, p: Project, at = Date.now()) => {
    const list = await addCommit({ id: uid(), projectId: p.id, message, at, parent: gitRef.current.commits[0]?.id ?? null, project: p })
    setGit(list, gitRef.current.base)
  }
  const needCommit = () => {
    if (gitState(latest.current, gitRef.current.commits, gitRef.current.base).dirty) throw new Error(tr('コミットしていない変更があります。先にコミットしてください'))
  }

  const status: SyncStatus = !on ? 'off' : phase === 'idle' && link!.role === 'viewer' ? 'readonly' : phase

  return {
    server,
    link,
    status,
    error,
    // Commits (newest first), the base, and the state of the open project: changes not committed, commits not pushed, the server ahead.
    commits,
    base,
    dirty,
    ahead,
    behind,
    check,
    // A named copy of the open project, kept in this browser.
    async commit(message: string) {
      if (!gitState(latest.current, gitRef.current.commits, gitRef.current.base).dirty) throw new Error(tr('コミットする変更がありません'))
      await addCommitNow(message.trim() || tr('変更'), latest.current)
      setDirty(false)
    },
    // Sends the newest commit to the server.
    async push() {
      const s = getServer()
      const p = latest.current
      const l = getLink(p.id)
      if (!s || !l) throw new Error(tr('サーバーにつながっていません'))
      if (l.role === 'viewer') throw new Error(tr('閲覧のみのため、Push できません'))
      needCommit()
      const { commits: cs, base: b } = gitRef.current
      const head = cs[0]
      if (!head || (b && head.at <= b.at)) throw new Error(tr('Push するコミットがありません'))
      busy.current = true
      setPhase('syncing')
      try {
        const rev = await api.save(s, head.project, l.rev, b ? splitDocs(b.project).rows : undefined)
        sent.current = head.project
        sentDocs.current = splitDocs(head.project).rows
        setLink(p.id, { ...l, rev })
        await saveBase({ projectId: p.id, rev, project: head.project, at: head.at })
        setBehind(false)
        setPhase('idle')
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          setBehind(true)
          setPhase('idle')
          throw new Error(tr('サーバーが先に進んでいます。先に Pull してください'))
        }
        fail(e)
        throw e
      } finally {
        busy.current = false
      }
    },
    // Takes the server's changes in: as they are when nothing was changed here, else merged with the open project (what both changed differently is settled by `choices`).
    async pull(choices?: Record<string, Choice>): Promise<{ kind: 'same' | 'taken' | 'merged' | 'conflicts' | 'nobase'; conflicts?: Conflict[] }> {
      const s = getServer()
      const p = latest.current
      const l = getLink(p.id)
      if (!s || !l) throw new Error(tr('サーバーにつながっていません'))
      needCommit()
      busy.current = true
      setPhase('syncing')
      try {
        const r = await api.get(s, p.id)
        const plan = planPull({ working: p, base: gitRef.current.base, theirs: r.project, theirRev: r.rev, linkRev: l.rev, choices })
        if (plan.kind === 'same') {
          setBehind(false)
          setPhase('idle')
          return { kind: 'same' }
        }
        // A project kept there before commits existed has no base: the person chooses which to keep (the dialog of a conflict).
        if (plan.kind === 'nobase') {
          setPhase('conflict')
          return { kind: 'nobase' }
        }
        if (plan.kind === 'merge' && plan.conflicts.length) {
          setPhase('idle')
          return { kind: 'conflicts', conflicts: plan.conflicts }
        }
        const next = plan.kind === 'take' ? plan.project : plan.merged
        const now = Date.now()
        await putProject(next)
        sent.current = r.project
        sentDocs.current = splitDocs(r.project).rows
        setLink(p.id, { ...l, rev: r.rev, role: r.role })
        await saveBase({ projectId: p.id, rev: r.rev, project: r.project, at: now })
        if (plan.kind === 'merge') await addCommitNow(tr('Pull: サーバー rev {rev} を取り込み', { rev: r.rev }), next, now + 1)
        loader.current(next, true)
        setBehind(false)
        setPhase('idle')
        return { kind: plan.kind === 'take' ? 'taken' : 'merged' }
      } catch (e) {
        fail(e)
        throw e
      } finally {
        busy.current = false
      }
    },
    // Branches of a project that is only in this browser (see ./localBranches.ts). Cutting and merging start from committed states.
    parentOf: getParent,
    async cutLocal(name: string): Promise<Project> {
      needCommit()
      return cutBranch(latest.current, name)
    },
    async planLocal(sourceId: string, targetId: string, choices: Record<string, Choice> = {}) {
      const get = async (id: string) => (id === latest.current.id ? latest.current : await readProject(id))
      const [source, target] = await Promise.all([get(sourceId), get(targetId)])
      if (!source || !target) throw new Error(tr('プロジェクトが見つかりません'))
      return { source, target, view: await planMerge(source, target, choices) }
    },
    // Merges `source` into `target`; when the target is the open project it is shown as it is now.
    async mergeLocal(sourceId: string, targetId: string, choices: Record<string, Choice>) {
      needCommit()
      const get = async (id: string) => (id === latest.current.id ? latest.current : await readProject(id))
      const [source, target] = await Promise.all([get(sourceId), get(targetId)])
      if (!source || !target) throw new Error(tr('プロジェクトが見つかりません'))
      const merged = await applyMerge(source, target, choices)
      if (target.id === latest.current.id) {
        await addCommitNow(tr('マージ: 「{from}」を取り込み', { from: source.name }), merged)
        loader.current(merged, true)
      } else {
        await keepCommit(mergeCommit(merged, source, (await listCommits(target.id))[0]?.id ?? null))
      }
    },
    removeLocal: removeBranch,
    // Throws the changes not committed away: the open project goes back to what the changes are counted from (the newest commit, or what was taken in from the server since), like `git reset --hard`.
    async discardChanges() {
      const ref = reference(gitRef.current.commits, gitRef.current.base)
      if (!ref) throw new Error(tr('戻す先のコミットがありません'))
      const p = { ...ref, updatedAt: Date.now() }
      await putProject(p)
      loader.current(p, true)
      setDirty(false)
    },
    // Goes back to the state of a commit (the open project becomes that; the later commits stay).
    async restoreCommit(c: Commit) {
      const p = { ...c.project, updatedAt: Date.now() }
      await putProject(p)
      loader.current(p, true)
    },
    // Sign in / out.
    async login(url: string, email: string, password: string) {
      setServer(await api.login(url, email, password))
    },
    async verify(url: string, email: string, code: string) {
      setServer(await api.verify(url, email, code))
    },
    resend: (url: string, email: string) => api.resend(url, email),
    async logout() {
      const s = getServer()
      if (s) await api.logout(s).catch(() => {})
      setServer(null)
    },
    // The open project is kept on the server from now on.
    async connect() {
      const s = getServer()
      if (!s) return
      const p = latest.current
      const rev = await api.create(s, p)
      sent.current = p
      sentDocs.current = splitDocs(p).rows
      setLink(p.id, { rev, role: 'owner' })
      await saveBase({ projectId: p.id, rev, project: p, at: Date.now() })
    },
    invite: (email: string, role: 'editor' | 'viewer') => api.invite(getServer() as Server, latest.current.id, email, role),
    // Deletes a project of the server (the owner only); if it is the open one, the link is cut and the copy stays in this browser.
    async deleteRemote(id: string) {
      await api.deleteProject(getServer() as Server, id)
      setLink(id, null)
    },
    members: () => api.members(getServer() as Server, latest.current.id),
    openId: () => latest.current.id,
    branches: () => api.branches(getServer() as Server, latest.current.id),
    // Cuts a branch from the open project and returns it (the caller opens it).
    async createBranch(name: string): Promise<Project> {
      const s = getServer() as Server
      const id = await api.createBranch(s, latest.current.id, name)
      const r = await api.get(s, id)
      await putProject(r.project)
      setLink(id, { rev: r.rev, role: r.role, branch: true })
      await putBase({ projectId: id, rev: r.rev, project: r.project, at: Date.now() })
      return r.project
    },
    mergeBranch: (source: string, into: string, o: { apply: boolean; choices?: Record<string, 'ours' | 'theirs'> }) => api.merge(getServer() as Server, source, into, o),
    snapshots: () => api.snapshots(getServer() as Server, latest.current.id),
    saveSnapshot: (label: string, note: string) => api.saveSnapshot(getServer() as Server, latest.current.id, label, note),
    deleteSnapshot: (id: string) => api.deleteSnapshot(getServer() as Server, latest.current.id, id),
    snapshotDiff: (from: string) => api.diff(getServer() as Server, latest.current.id, from),
    // Goes back on the server, then takes the result as the open project.
    async restoreSnapshot(id: string) {
      await api.restoreSnapshot(getServer() as Server, latest.current.id, id)
      await adopt()
    },
    setMember: (userId: string, change: { role?: 'editor' | 'viewer'; alias?: string }) => api.setMember(getServer() as Server, latest.current.id, userId, change),
    removeMember: (userId: string) => api.removeMember(getServer() as Server, latest.current.id, userId),
    invitations: () => api.invitations(getServer() as Server, latest.current.id),
    cancelInvitation: (code: string) => api.cancelInvitation(getServer() as Server, latest.current.id, code),
    accept: (code: string) => api.accept(getServer() as Server, code),
    disconnect: () => setLink(latest.current.id, null),
    // Marks the projects of the list that are branches (opened before the mark existed), so that the project panel does not list them.
    markBranches(list: RemoteProject[]) {
      for (const r of list) {
        const l = getLink(r.id)
        if (l && r.parentId && !l.branch) setLink(r.id, { ...l, branch: true })
      }
    },
    remoteList: async (): Promise<RemoteProject[]> => (server ? api.projects(server) : []),
    // A project of the server, as a project of this browser (the caller opens it).
    async fetchRemote(id: string): Promise<Project> {
      const s = getServer() as Server
      const r = await api.get(s, id)
      await putProject(r.project)
      await putBase({ projectId: id, rev: r.rev, project: r.project, at: Date.now() })
      const branch = await api.branches(s, id).then(
        (b) => !!b.parent,
        () => undefined,
      )
      setLink(id, { rev: r.rev, role: r.role, ...(branch ? { branch } : {}) })
      return r.project
    },
    // Resolving a conflict.
    useServer: adopt,
    async keepMine() {
      const s = getServer()
      const p = latest.current
      if (!s) return
      busy.current = true
      try {
        const now = await api.get(s, p.id)
        const rev = await api.save(s, p, now.rev)
        sent.current = p
        sentDocs.current = splitDocs(p).rows
        setLink(p.id, { rev, role: now.role })
        await saveBase({ projectId: p.id, rev, project: p, at: Date.now() })
        setBehind(false)
        setPhase('idle')
      } catch (e) {
        fail(e)
      } finally {
        busy.current = false
      }
    },
    async keepCopy() {
      const p = latest.current
      const now = Date.now()
      await putProject({ ...p, id: uid(), name: tr('{name} のコピー', { name: p.name }), createdAt: now, updatedAt: now })
      await adopt()
    },
  }
}
export type Sync = ReturnType<typeof useSync>
