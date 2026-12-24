import { openDB } from 'idb'
import { isFromNewerApp, migrate } from './project'
import type { InstalledPlugin } from './plugins/types'
import { diffDocs, joinDocs, splitDocs, type DocRow } from './docs/split'
import type { Project } from './types'

const OLD_DB = 'er-diagram-tool'

const open = async () => {
  const db = await openDB('webuml', 1, {
    upgrade(d) {
      d.createObjectStore('projects', { keyPath: 'id' })
    },
  })
  // One-time copy from the pre-rename database; the old one is left untouched.
  try {
    if ((await db.count('projects')) === 0 && (await indexedDB.databases?.())?.some((d) => d.name === OLD_DB)) {
      const old = await openDB(OLD_DB)
      if (old.objectStoreNames.contains('projects')) {
        const all = await old.getAll('projects')
        const tx = db.transaction('projects', 'readwrite')
        await Promise.all([...all.map((p) => tx.store.put(p)), tx.done])
      }
      old.close()
    }
  } catch {
    /* nothing to carry over */
  }
  return db
}
const dbp = open()

// The detailed design (Markdown) of every project is kept in its own database, one record per object, apart from the project it belongs to: a large text then does not
// make every save of the project large. (A database of its own, for the reason the plugins have one: raising the version of the projects database would wait for other tabs.)
// A project is saved with its Markdown rows first, then itself; one that was saved before this (Markdown inside the project) is read as it is and split on its next save.
interface DocRecord extends DocRow {
  projectId: string
}
const docsDb = () =>
  openDB('webuml-docs', 1, {
    upgrade(d) {
      d.createObjectStore('docs', { keyPath: ['projectId', 'diagramId', 'objectId'] }).createIndex('projectId', 'projectId')
    },
  })
const ddbp = docsDb()
const rowsOf = async (projectId: string): Promise<DocRow[]> => ((await (await ddbp).getAllFromIndex('docs', 'projectId', projectId)) as DocRecord[]).map(({ diagramId, objectId, body }) => ({ diagramId, objectId, body }))

// A project saved by a newer release (another tab, or this device before it fell back to an older copy) stays stored untouched: it is not listed or opened, so it cannot be overwritten.
export const listProjects = async () => {
  const all = ((await (await dbp).getAll('projects')) as Record<string, any>[]).filter((raw) => !isFromNewerApp(raw)).map(migrate)
  return Promise.all(all.map(async (p) => joinDocs(p, await rowsOf(p.id))))
}
// Without loading the projects: how many there are and which was changed last (a start of the app must not read every project, only the one it opens).
export const projectIndex = async (): Promise<{ count: number; newest?: string }> => {
  let count = 0
  let newest: { id: string; at: number } | undefined
  let cur = await (await dbp).transaction('projects').store.openCursor()
  while (cur) {
    const raw = cur.value as Record<string, any>
    if (!isFromNewerApp(raw)) {
      count++
      const at = typeof raw.updatedAt === 'number' ? raw.updatedAt : 0
      if (!newest || at > newest.at) newest = { id: String(raw.id), at }
    }
    cur = await cur.continue()
  }
  return { count, newest: newest?.id }
}
export const getProject = async (id: string) => {
  const raw = await (await dbp).get('projects', id)
  return raw && !isFromNewerApp(raw) ? joinDocs(migrate(raw), await rowsOf(id)) : undefined
}
export const putProject = async (p: Project) => {
  const { core, rows } = splitDocs(p)
  const { upserts, deletes } = diffDocs(await rowsOf(p.id), rows)
  if (upserts.length || deletes.length) {
    const tx = (await ddbp).transaction('docs', 'readwrite')
    await Promise.all([...deletes.map((r) => tx.store.delete([p.id, r.diagramId, r.objectId])), ...upserts.map((r) => tx.store.put({ ...r, projectId: p.id })), tx.done])
  }
  await (await dbp).put('projects', core)
}
export const deleteProject = async (id: string) => {
  await (await dbp).delete('projects', id)
  const tx = (await ddbp).transaction('docs', 'readwrite')
  await Promise.all([...(await tx.store.index('projectId').getAllKeys(id)).map((k) => tx.store.delete(k)), tx.done])
}

// Plugins live in their own database: raising the version of the projects database would wait for every other open tab
// of an older release to close, and project loading must never depend on that.
const pluginDb = () =>
  openDB('webuml-plugins', 1, {
    upgrade(d) {
      d.createObjectStore('plugins', { keyPath: 'pkg.id' })
    },
  })
const pdbp = pluginDb()
export const listPlugins = async () => (await (await pdbp).getAll('plugins')) as InstalledPlugin[]
export const putPlugin = async (p: InstalledPlugin) => {
  await (await pdbp).put('plugins', p)
}
export const deletePlugin = async (id: string) => {
  await (await pdbp).delete('plugins', id)
}

const LAST = 'webuml:last'
export const getLastId = () => {
  try {
    return localStorage.getItem(LAST) ?? localStorage.getItem('er-diagram-tool:last')
  } catch {
    return null
  }
}
export const setLastId = (id: string) => {
  try {
    localStorage.setItem(LAST, id)
  } catch {
    /* storage unavailable */
  }
}
