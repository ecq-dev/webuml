import { describe, expect, it } from 'vitest'
import { newProject } from '../../project'
import type { StateDiagram } from '../../types'
import { toStateMarkdown, toStateMermaid } from './export'
import { newStateDiagram, newStateNode, newTransition, normalizeStateDiagram, transitionLabel } from './model'

const sample = (): StateDiagram => {
  const start = newStateNode(1, 'initial', 0, 0)
  const a = { ...newStateNode(1, 'state', 0, 0), name: 'Open', activities: 'entry / notify' }
  const b = { ...newStateNode(2, 'state', 0, 0), name: 'Closed' }
  const end = newStateNode(1, 'final', 0, 0)
  return {
    ...newStateDiagram('D'),
    states: [start, a, b, end],
    transitions: [newTransition(start.id, a.id), { ...newTransition(a.id, b.id), trigger: 'close', guard: 'ok', action: 'log' }, newTransition(b.id, end.id), newTransition(a.id, a.id)],
  }
}

describe('state machine diagram', () => {
  it('writes a transition as event [guard] / action', () => {
    expect(transitionLabel({ trigger: 'close', guard: 'ok', action: 'log' })).toBe('close [ok] / log')
    expect(transitionLabel({ trigger: '', guard: '', action: '' })).toBe('')
  })
  it('exports Mermaid with the start and end marks as [*]', () => {
    const out = toStateMermaid(newProject('P'), sample())
    expect(out.split('\n')[0]).toBe('stateDiagram-v2')
    expect(out).toContain('state "Open" as s2')
    expect(out).toContain('s2 : entry / notify')
    expect(out).toContain('[*] --> s2')
    expect(out).toContain('s2 --> s3: close [ok] / log')
    expect(out).toContain('s3 --> [*]')
    expect(out).toContain('s2 --> s2')
    // Each transition once.
    expect(out.split('\n').filter((l) => l.includes('-->'))).toHaveLength(4)
  })
  it('nests the states a composite state holds, with its own start mark inside', () => {
    const d = sample()
    d.states[1] = { ...d.states[1], x: 0, y: 0, w: 600, h: 400 }
    d.states[0] = { ...d.states[0], x: 20, y: 60 }
    d.states[2] = { ...d.states[2], x: 1000, y: 0 }
    d.states[3] = { ...d.states[3], x: 1200, y: 0 }
    const inner = { ...newStateNode(3, 'state', 100, 200), name: 'Inner' }
    d.states.push(inner)
    const out = toStateMermaid(newProject('P'), d)
    expect(out).toMatch(/state "Open" as s2 \{\n    state "Inner" as s5\n    \[\*\] --> s2\n  \}/)
  })
  it('lists each state with where it goes', () => {
    expect(toStateMarkdown(newProject('P'), sample())).toContain('| Open | entry / notify | close [ok] / log → Closed<br>→ Open |')
  })
  it('fills in missing fields', () => {
    const d = normalizeStateDiagram({ states: [{ id: 'a', kind: 'x' }], transitions: [{ from: 'a', to: 'a' }] }, { id: 'x', name: 'D' })
    expect(d.states[0]).toMatchObject({ kind: 'state', activities: '', w: 0 })
    expect(d.transitions[0]).toMatchObject({ trigger: '', guard: '', action: '' })
  })
  it('fork and join are bars, written as <<fork>> / <<join>>, and kept when a file is read', () => {
    const d = sample()
    const f = newStateNode(0, 'fork', 0, 0)
    const j = newStateNode(0, 'join', 0, 0)
    const out = toStateMermaid(newProject('P'), { ...d, states: [...d.states, f, j], transitions: [...d.transitions, newTransition(d.states[1].id, f.id), newTransition(f.id, j.id)] })
    expect(out).toContain('state s5 <<fork>>')
    expect(out).toContain('state s6 <<join>>')
    expect(out).toContain('s5 --> s6')
    const back = normalizeStateDiagram({ states: [f, j] }, { id: 'x', name: 'x' })
    expect(back.states.map((s) => s.kind)).toEqual(['fork', 'join'])
  })
})
