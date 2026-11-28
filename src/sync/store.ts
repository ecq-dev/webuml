import type { Role, Server } from './api'

// What the app remembers about the server, in this browser only: where it is, who is signed in, and which projects are kept there (and at which rev).
const SERVER = 'webuml:server'
const LINK = 'webuml:sync:'
const EVENT = 'webuml-sync'

export interface Link {
  rev: number
  role: Role
  // A branch (cut from another project): it is not listed in the project panel; the branch panel shows it.
  branch?: boolean
}

const read = (key: string): any => {
  try {
    const v = localStorage.getItem(key)
    return v ? JSON.parse(v) : null
  } catch {
    return null
  }
}
const write = (key: string, v: unknown) => {
  try {
    if (v === null) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(v))
  } catch {
    /* storage unavailable */
  }
  window.dispatchEvent(new Event(EVENT))
}

export const getServer = (): Server | null => {
  const v = read(SERVER)
  return v && typeof v.url === 'string' && typeof v.token === 'string' ? v : null
}
export const setServer = (s: Server | null) => write(SERVER, s)
export const getLink = (id: string): Link | null => {
  const v = read(LINK + id)
  return v && typeof v.rev === 'number' ? v : null
}
// Keeps the `branch` mark of the link when a link is written again without it.
export const setLink = (id: string, l: Link | null) => write(LINK + id, l && l.branch === undefined && getLink(id)?.branch ? { ...l, branch: true } : l)
export const isBranchLink = (id: string): boolean => !!getLink(id)?.branch
// A registration waiting for the code that was mailed. Kept so that going to the mail app and coming back (the page may be read again) does not lose it; only the address is kept, never the password.
const PENDING = 'webuml:pending'
const PENDING_MS = 30 * 60_000
export interface Pending {
  url: string
  email: string
}
export const getPending = (): Pending | null => {
  const v = read(PENDING)
  if (!v || typeof v.url !== 'string' || typeof v.email !== 'string' || typeof v.at !== 'number' || Date.now() - v.at > PENDING_MS) return null
  return { url: v.url, email: v.email }
}
export const setPending = (p: Pending | null) => write(PENDING, p && { ...p, at: Date.now() })
// Called when the server, the sign-in or a link changes.
export const onSyncChange = (fn: () => void) => {
  window.addEventListener(EVENT, fn)
  window.addEventListener('storage', fn)
  return () => {
    window.removeEventListener(EVENT, fn)
    window.removeEventListener('storage', fn)
  }
}
