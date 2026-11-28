import { describe, expect, it } from 'vitest'
import { newProject } from '../project'
import { ApiError, cleanUrl, client } from './api'

const reply = (status: number, body: unknown, headers: Record<string, string> = {}) => Promise.resolve(new Response(JSON.stringify(body), { status, headers }))
const server = { url: 'https://s.example/', token: 't0k', email: 'a@example.com', name: '', admin: false }

describe('server client', () => {
  it('cleans the address a person typed', () => {
    expect(cleanUrl(' https://s.example/api/ ')).toBe('https://s.example')
    expect(cleanUrl('http://localhost:8080')).toBe('http://localhost:8080')
  })
  it('signs in and keeps the token', async () => {
    const calls: { url: string; init: RequestInit }[] = []
    const c = client(((url: string, init: RequestInit) => (calls.push({ url, init }), reply(200, { token: 'wses_x', user: { email: 'a@example.com', name: 'A', admin: true } }))) as any)
    expect(await c.login('https://s.example/', 'a@example.com', 'pw')).toEqual({ url: 'https://s.example', token: 'wses_x', email: 'a@example.com', name: 'A', admin: true })
    expect(calls[0].url).toBe('https://s.example/api/auth/login')
    expect(JSON.parse(String(calls[0].init.body))).toMatchObject({ email: 'a@example.com', password: 'pw' })
  })
  it('sends the token and the rev a save was made from', async () => {
    let seen: RequestInit = {}
    const p = newProject('P')
    const c = client(((_: string, init: RequestInit) => ((seen = init), reply(200, { rev: 5 }))) as any)
    expect(await c.save(server, p, 4)).toBe(5)
    expect(seen.method).toBe('PUT')
    expect(seen.headers).toMatchObject({ Authorization: 'Bearer t0k', 'If-Match': '"4"' })
  })
  it('tells a conflict (with the server rev), a bad sign-in and an unreachable server apart', async () => {
    const p = newProject('P')
    const err = async (f: typeof fetch) =>
      client(f)
        .save(server, p, 1)
        .catch((e: ApiError) => e)
    const conflict = await err((() => reply(409, { error: 'someone saved', rev: 7 })) as any)
    expect(conflict).toMatchObject({ status: 409, rev: 7 })
    expect(await err((() => reply(401, { error: 'no' })) as any)).toMatchObject({ status: 401 })
    expect(await err((() => Promise.reject(new TypeError('failed'))) as any)).toMatchObject({ status: 0 })
  })
  it('reads a project of the server through the same migration as a file', async () => {
    const p = { ...newProject('P'), id: 'abcdefgh1' }
    const c = client((() => reply(200, { project: p, rev: 3, role: 'editor' })) as any)
    const r = await c.get(server, p.id)
    expect(r).toMatchObject({ rev: 3, role: 'editor' })
    expect(r.project.name).toBe('P')
    expect(r.project.diagrams).toHaveLength(1)
  })
})
