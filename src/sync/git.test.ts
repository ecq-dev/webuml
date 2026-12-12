import { describe, expect, it } from 'vitest'
import { newProject } from '../project'
import { newColumn, newEntity, newErDiagram } from '../diagrams/er/model'
import { canFollow, changed, gitState, keepNewest, planPull, reference, type Base, type Commit } from './git'
import type { Project } from '../types'

const base0 = (): Project => {
  const e = { ...newEntity('table', 1), physicalName: 'users', columns: [newColumn({ logicalName: 'ID', physicalName: 'id', type: 'BIGINT', pk: true })] }
  return { ...newProject('p'), entities: [e], diagrams: [{ ...newErDiagram('ER'), placements: [{ entityId: e.id, x: 0, y: 0 }] }] }
}
const rename = (p: Project, name: string): Project => ({ ...p, entities: p.entities.map((e, i) => (i ? e : { ...e, logicalName: name })) })
const comment = (p: Project, text: string): Project => ({ ...p, entities: p.entities.map((e, i) => (i ? e : { ...e, comment: text })) })
const commit = (project: Project, at: number): Commit => ({ id: `c${at}`, projectId: project.id, message: 'm', at, parent: null, project })
const baseOf = (project: Project, at: number, rev = 1): Base => ({ projectId: project.id, rev, project, at })

describe('changed', () => {
  it('ignores updatedAt only', () => {
    const p = base0()
    expect(changed(p, { ...p, updatedAt: p.updatedAt + 5 })).toBe(false)
    expect(changed(p, rename(p, 'x'))).toBe(true)
  })
})

describe('gitState', () => {
  const p = base0()
  it('is clean when nothing differs from the base', () => {
    expect(gitState(p, [], baseOf(p, 10))).toEqual({ dirty: false, ahead: 0 })
  })
  it('is dirty after an edit, and ahead after a commit', () => {
    const e = rename(p, 'x')
    expect(gitState(e, [], baseOf(p, 10))).toEqual({ dirty: true, ahead: 0 })
    expect(gitState(e, [commit(e, 20)], baseOf(p, 10))).toEqual({ dirty: false, ahead: 1 })
    expect(gitState(comment(e, 'y'), [commit(e, 20)], baseOf(p, 10))).toEqual({ dirty: true, ahead: 1 })
  })
  it('is not ahead once the commit was pushed (the base is as new as it)', () => {
    const e = rename(p, 'x')
    expect(gitState(e, [commit(e, 20)], baseOf(e, 20))).toEqual({ dirty: false, ahead: 0 })
  })
  it('compares with the base when it is newer than the newest commit (the server was taken in)', () => {
    const e = rename(p, 'x')
    const theirs = comment(p, 'z')
    expect(reference([commit(e, 20)], baseOf(theirs, 30))).toBe(theirs)
    expect(gitState(theirs, [commit(e, 20)], baseOf(theirs, 30))).toEqual({ dirty: false, ahead: 0 })
  })
})

describe('keepNewest', () => {
  it('keeps the newest ones', () => {
    const cs = [1, 2, 3, 4, 5].map((i) => commit(base0(), i))
    const { keep, drop } = keepNewest(cs, 3)
    expect(keep.map((c) => c.at)).toEqual([5, 4, 3])
    expect(drop.map((c) => c.at)).toEqual([2, 1])
  })
})

describe('planPull', () => {
  const b = base0()
  const base = baseOf(b, 10, 3)
  it('says it is the same when the revs are', () => {
    expect(planPull({ working: b, base, theirs: b, theirRev: 3, linkRev: 3 }).kind).toBe('same')
  })
  it('asks the person when there is no base', () => {
    expect(planPull({ working: b, base: null, theirs: b, theirRev: 4, linkRev: 3 }).kind).toBe('nobase')
  })
  it('takes the server as it is when nothing was changed here', () => {
    const theirs = rename(b, 'server')
    const r = planPull({ working: b, base, theirs, theirRev: 4, linkRev: 3 })
    expect(r).toEqual({ kind: 'take', project: theirs })
  })
  it('merges changes made on both sides to different things', () => {
    const r = planPull({ working: rename(b, 'mine'), base, theirs: comment(b, 'theirs'), theirRev: 4, linkRev: 3 })
    expect(r.kind).toBe('merge')
    if (r.kind !== 'merge') return
    expect(r.conflicts).toEqual([])
    expect(r.merged.entities[0].logicalName).toBe('mine')
    expect(r.merged.entities[0].comment).toBe('theirs')
  })
  it('reports what both changed differently, and settles it by the choice', () => {
    const working = rename(b, 'mine')
    const theirs = rename(b, 'theirs')
    const r = planPull({ working, base, theirs, theirRev: 4, linkRev: 3 })
    expect(r.kind === 'merge' && r.conflicts.length).toBe(1)
    if (r.kind !== 'merge') return
    const s = planPull({ working, base, theirs, theirRev: 4, linkRev: 3, choices: { [r.conflicts[0].path]: 'theirs' } })
    expect(s.kind === 'merge' && s.conflicts.length).toBe(0)
    expect(s.kind === 'merge' && s.merged.entities[0].logicalName).toBe('theirs')
  })
})

describe('canFollow', () => {
  const p = base0()
  it('takes the server in when nothing was changed or left unpushed', () => {
    expect(canFollow(p, [], baseOf(p, 10))).toBe(true)
  })
  it('does not when there are changes, or a commit not pushed, or no base', () => {
    expect(canFollow(rename(p, 'x'), [], baseOf(p, 10))).toBe(false)
    const e = rename(p, 'x')
    expect(canFollow(e, [commit(e, 20)], baseOf(p, 10))).toBe(false)
    expect(canFollow(p, [], null)).toBe(false)
  })
})
