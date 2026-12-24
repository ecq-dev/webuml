import { describe, expect, it } from 'vitest'
import { newProject } from '../../project'
import type { SequenceDiagram } from '../../types'
import { toSequenceMarkdown, toSequenceMermaid, toSequencePlantUML } from './export'
import { GAP, STEP, slotAt } from './flow'
import { activations, barAt, fixFragments, fragmentSpan, lifespan, newMessage, PAD_CLOSE, PAD_CUT, PAD_OPEN, rowShifts, newParticipant, newSequenceDiagram, normalizeSequenceDiagram, wrapMessages } from './model'

const sample = (): SequenceDiagram => {
  const a = { ...newParticipant(1, 'actor', 300), name: 'User' }
  const b = { ...newParticipant(2, 'participant', 0), name: 'API' }
  return { ...newSequenceDiagram('D'), participants: [a, b], messages: [{ ...newMessage(a.id, b.id), label: 'order()' }, { ...newMessage(b.id, b.id, 'async'), label: 'log' }, { ...newMessage(b.id, a.id, 'return'), label: 'ok' }] }
}

describe('sequence diagram', () => {
  it('exports Mermaid with participants left to right and messages in order', () => {
    const out = toSequenceMermaid(newProject('P'), sample())
    expect(out.split('\n').slice(0, 3)).toEqual(['sequenceDiagram', '  participant p1 as API', '  actor p2 as User'])
    expect(out).toContain('  autonumber')
    expect(out).toContain('p2->>+p1: order()')
    expect(out).toContain('p1-)p1: log')
    expect(out).toContain('p1-->>-p2: ok')
  })
  it('lists the messages with their order', () => {
    expect(toSequenceMarkdown(newProject('P'), sample())).toContain('| 1 | User | API | 同期 | order() |')
  })
  it('fills in missing fields', () => {
    const d = normalizeSequenceDiagram({ participants: [{ id: 'a', kind: 'x' }], messages: [{ from: 'a', to: 'a' }] }, { id: 'x', name: 'D' })
    expect(d.participants[0]).toMatchObject({ kind: 'participant', name: '', y: 0 })
    expect(d.messages[0]).toMatchObject({ kind: 'sync', label: '' })
  })
})

describe('message height', () => {
  it('maps a height on the lifeline to the nearest place in the list', () => {
    expect(slotAt(44 + GAP, 44)).toBe(0)
    expect(slotAt(44 + GAP + STEP * 2 + 10, 44)).toBe(2)
    expect(slotAt(0, 44)).toBeLessThan(0)
  })
})

describe('activation bars', () => {
  const ps = ['A', 'B', 'C'].map((n, i) => ({ ...newParticipant(i + 1, 'participant', i * 200), name: n }))
  const [a, b, c] = ps.map((p) => p.id)
  const msgs = (...l: [string, string, ('sync' | 'async' | 'return')?][]) => l.map(([f, t, k]) => newMessage(f, t, k ?? 'sync'))
  const on = (bars: ReturnType<typeof activations>, p: string) => bars.filter((x) => x.participant === p).map((x) => [x.level, x.start, x.end])

  it('a call opens a bar on the receiver that its return closes; the sender needs none', () => {
    const bars = activations(msgs([a, b], [b, a, 'return']))
    expect(on(bars, b)).toEqual([[0, 0, 1]])
    expect(on(bars, a)).toEqual([])
  })
  it('a message to itself puts a bar on its own lifeline, nested when it is already busy', () => {
    expect(on(activations(msgs([a, a])), a)).toEqual([[0, 0, 0]])
    expect(on(activations(msgs([a, b], [b, b], [b, a, 'return'])), b)).toEqual([[0, 0, 2], [1, 1, 1]])
    // What it sends afterwards starts from the lifeline, not from the bar of the message to itself.
    const after = activations(msgs([a, a], [a, b]))
    expect(on(after, a)).toEqual([[0, 0, 0]])
    expect(barAt(after, a, 1)).toBeUndefined()
  })
  it('a call received while busy is a sub-process one level to the right', () => {
    const bars = activations(msgs([a, b], [b, c], [c, b, 'return'], [b, a, 'return']))
    expect(on(bars, b)).toEqual([[0, 0, 3]])
    expect(on(bars, c)).toEqual([[0, 1, 2]])
    const nested = activations(msgs([a, b], [b, b], [b, b, 'return'], [b, a, 'return']))
    expect(on(nested, b)).toEqual([[0, 0, 3], [1, 1, 2]])
  })
  it('without a return the bar lasts while the participant goes on sending, covering what is inside it', () => {
    const bars = activations(msgs([a, b], [b, c], [b, c], [a, c]))
    expect(bars.find((x) => x.participant === b)).toMatchObject({ start: 0, end: 2, closed: false })
    expect(bars.find((x) => x.participant === c && x.start === 3)).toMatchObject({ end: 3 })
  })
  it('finds the bar an arrow touches', () => {
    const bars = activations(msgs([a, b], [b, b], [b, b, 'return'], [b, a, 'return']))
    expect(barAt(bars, b, 1)?.level).toBe(1)
    expect(barAt(bars, b, 3)?.level).toBe(0)
    expect(barAt(bars, a, 0)).toBeUndefined()
  })
  it('Mermaid marks only the bars of called participants with + and -', () => {
    const d = { ...newSequenceDiagram('D'), participants: ps, messages: msgs([a, b], [b, c], [b, a, 'return']) }
    const out = toSequenceMermaid(newProject('P'), d)
    expect(out).toContain('p1->>+p2: ')
    expect(out).toContain('p2-->>-p1: ')
    expect(out).toContain('p2->>p3: ')
  })

  it('bars that merely follow each other stay on the line', () => {
    const bars = activations(msgs([a, b, 'async'], [a, b, 'async'], [a, b, 'async']))
    expect(on(bars, b)).toEqual([[0, 0, 0], [0, 1, 1], [0, 2, 2]])
    const calls = activations(msgs([a, b], [b, a, 'return'], [a, b], [b, a, 'return']))
    expect(on(calls, b)).toEqual([[0, 0, 1], [0, 2, 3]])
  })
  it('a length set by hand wins, and a bar it passes over becomes a sub-process', () => {
    const m = msgs([a, b], [b, a, 'return'], [a, b], [b, a, 'return'])
    const first = activations(m).find((x) => x.participant === b)!
    const bars = activations(m, [{ key: first.key, start: m[0].id, end: m[3].id }])
    expect(on(bars, b)).toEqual([[0, 0, 3], [1, 2, 3]])
  })
  it('ignores a hand-set length whose messages are gone', () => {
    const m = msgs([a, b], [b, a, 'return'])
    const key = activations(m).find((x) => x.participant === b)!.key
    expect(on(activations(m, [{ key, start: 'x', end: 'y' }]), b)).toEqual([[0, 0, 1]])
  })
  it('a length may end between two messages', () => {
    const m = msgs([a, b], [b, a, 'return'], [a, c], [c, a, 'return'])
    const key = activations(m).find((x) => x.participant === b)!.key
    const bars = activations(m, [{ key, start: m[0].id, end: m[1].id, endFrac: 0.5 }])
    expect(on(bars, b)).toEqual([[0, 0, 1.5]])
  })
})

describe('combined fragments', () => {
  const ps = ['A', 'B', 'C'].map((n, i) => ({ ...newParticipant(i + 1, 'participant', i * 200), name: n }))
  const [a, b, c] = ps.map((p) => p.id)
  const m = [newMessage(a, b), newMessage(b, c), newMessage(c, b, 'return'), newMessage(b, a, 'return')]
  const base = { ...newSequenceDiagram('D'), participants: ps, messages: m }

  it('wraps the messages from the first to the last chosen', () => {
    const { diagram } = wrapMessages(base, [m[2].id, m[1].id], 'alt')
    expect(diagram.fragments).toMatchObject([{ op: 'alt', start: m[1].id, end: m[2].id, operands: [{ guard: '' }] }])
    expect(fragmentSpan(diagram.fragments[0], m)).toEqual({ start: 1, end: 2, cuts: [] })
  })
  it('follows its messages when they move, and shrinks when a boundary message is removed', () => {
    const f = wrapMessages(base, [m[1].id, m[2].id], 'opt').diagram.fragments
    const moved = [m[0], m[2], m[1], m[3]]
    expect(fragmentSpan(f[0], moved)).toEqual({ start: 1, end: 2, cuts: [] })
    const fixed = fixFragments(m, [m[0], m[2], m[3]], f)
    expect(fixed).toMatchObject([{ start: m[2].id, end: m[2].id }])
    expect(fixFragments(m, [m[0], m[3]], f)).toEqual([])
  })
  it('Mermaid writes blocks with else for the operands, nested ones inside', () => {
    const outer = wrapMessages(base, [m[0].id, m[3].id], 'alt').diagram
    const f0 = { ...outer.fragments[0], operands: [{ guard: 'ok' }, { guard: 'ng', start: m[2].id }] }
    const inner = wrapMessages({ ...outer, fragments: [f0] }, [m[1].id], 'loop').diagram
    const out = toSequenceMermaid(newProject('P'), inner)
    const lines = out.split('\n').slice(4).filter((l) => l.trim() !== 'autonumber')
    expect(lines.map((l) => l.trim().split(':')[0])).toEqual(['alt ok', 'p1->>+p2', 'loop', 'p2->>+p3', 'end', 'else ng', 'p3-->>-p2', 'p2-->>-p1', 'end'])
  })
  it('keeps a stored fragment through normalization and drops a broken one', () => {
    const d = normalizeSequenceDiagram({ fragments: [{ id: 'f', op: 'par', start: 'x', end: 'y', operands: [{ guard: 'g' }, { guard: 'h', start: 'z' }] }, { op: 'zzz', start: 'x', end: 'y' }] }, { id: 'x', name: 'D' })
    expect(d.fragments).toMatchObject([{ op: 'par', operands: [{ guard: 'g' }, { guard: 'h', start: 'z' }] }])
  })
  it('leaves room for the frames: above the first message, at a dashed line and below the last', () => {
    const f = wrapMessages(base, [m[1].id, m[2].id], 'alt').diagram
    const cut = { ...f, fragments: [{ ...f.fragments[0], operands: [{ guard: '' }, { guard: '', start: m[2].id }] }] }
    expect(rowShifts(m, cut.fragments)).toEqual([0, PAD_OPEN, PAD_OPEN + PAD_CUT, PAD_OPEN + PAD_CUT + PAD_CLOSE, PAD_OPEN + PAD_CUT + PAD_CLOSE])
    expect(rowShifts(m, [])).toEqual([0, 0, 0, 0, 0])
    // A height maps to the message row it is nearest to, with the room taken into account.
    expect(slotAt(44 + GAP + STEP * 2 + PAD_OPEN + PAD_CUT, 44, cut)).toBe(2)
    expect(slotAt(44 + GAP + STEP * 2 + PAD_OPEN + PAD_CUT, 44, base)).toBe(4)
  })
})

describe('create, destroy, found, lost and ref', () => {
  const ps = ['A', 'B', 'C'].map((n, i) => ({ ...newParticipant(i + 1, 'participant', i * 200), name: n }))
  const [a, b, c] = ps.map((p) => p.id)
  const m = [newMessage(a, b), { ...newMessage(a, c), kind: 'create' as const }, newMessage(c, b), { ...newMessage(a, c), kind: 'destroy' as const }, { ...newMessage(a, b), kind: 'found' as const }, { ...newMessage(b, a), kind: 'lost' as const }]
  const d = { ...newSequenceDiagram('D'), participants: ps, messages: m }

  it('knows where a lifeline begins and ends', () => {
    expect(lifespan(m, c)).toEqual({ born: 1, died: 3 })
    expect(lifespan(m, a)).toEqual({})
  })
  it('opens no bar for creation, destruction and lost messages, but one for a found message', () => {
    const bars = activations(m)
    expect(bars.filter((x) => x.participant === c)).toHaveLength(0)
    expect(bars.some((x) => x.start === 4 && x.participant === b)).toBe(true)
    expect(bars.some((x) => x.start === 5)).toBe(false)
  })
  it('Mermaid creates and destroys', () => {
    const out = toSequenceMermaid(newProject('P'), d)
    expect(out).toContain('create participant p3 as C')
    expect(out.indexOf('participant p3 as C')).toBeGreaterThan(out.indexOf('create'))
    expect(out).toContain('destroy p3\n  p1-xp3')
  })
  it('PlantUML writes the same story, and a reference replaces its messages', () => {
    const f = wrapMessages(d, [m[0].id, m[2].id], 'ref').diagram
    const out = toSequencePlantUML(newProject('P'), { ...f, fragments: [{ ...f.fragments[0], operands: [{ guard: '認証' }] }] })
    expect(out).toContain('ref over p1, p3 : 認証')
    expect(out).not.toContain('create')
    const plain = toSequencePlantUML(newProject('P'), d)
    expect(plain).toContain('create participant "C" as p3')
    expect(plain).toContain('[-> p2')
    expect(plain).toContain('p2 ->]')
    expect(plain).toContain('destroy p3')
    expect(plain.startsWith('@startuml')).toBe(true)
    expect(plain.endsWith('@enduml')).toBe(true)
  })
})
