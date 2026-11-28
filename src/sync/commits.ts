import { openDB } from 'idb'
import { keepNewest, type Base, type Commit } from './git'

// The commits of the projects and the base of each (see ./git.ts), in a database of their own (raising the version of the projects database would wait for
// every other open tab of an older release to close).
const open = () =>
  openDB('webuml-commits', 1, {
    upgrade(d) {
      d.createObjectStore('commits', { keyPath: 'id' }).createIndex('projectId', 'projectId')
      d.createObjectStore('bases', { keyPath: 'projectId' })
    },
  })
const dbp = open()

// Newest first.
export const listCommits = async (projectId: string): Promise<Commit[]> => ((await (await dbp).getAllFromIndex('commits', 'projectId', projectId)) as Commit[]).sort((a, b) => b.at - a.at)

export async function addCommit(c: Commit): Promise<Commit[]> {
  const db = await dbp
  await db.put('commits', c)
  const { keep, drop } = keepNewest(await listCommits(c.projectId))
  if (drop.length) {
    const tx = db.transaction('commits', 'readwrite')
    await Promise.all([...drop.map((d) => tx.store.delete(d.id)), tx.done])
  }
  return keep
}

export const getBase = async (projectId: string): Promise<Base | null> => ((await (await dbp).get('bases', projectId)) as Base | undefined) ?? null
export const putBase = async (b: Base) => {
  await (await dbp).put('bases', b)
}

export const deleteBase = async (projectId: string) => {
  await (await dbp).delete('bases', projectId)
}

export async function deleteCommits(projectId: string) {
  const db = await dbp
  const tx = db.transaction(['commits', 'bases'], 'readwrite')
  await Promise.all([...(await tx.objectStore('commits').index('projectId').getAllKeys(projectId)).map((k) => tx.objectStore('commits').delete(k)), tx.objectStore('bases').delete(projectId), tx.done])
}
