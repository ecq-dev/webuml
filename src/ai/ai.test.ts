import { describe, expect, it } from 'vitest'
import { MAX_RULES, migrate, newProject } from '../project'
import type { ClassDiagram, ErDiagram, Project } from '../types'
import { runAgent, systemPrompt } from './agent'
import { repairItems, rulesPrompt, titleOf } from './history'
import { events, wire, turn, type Item } from './providers'
import { pluginFromProposal, runTool, TOOLS } from './tools'

const er = (p: Project) => p.diagrams[0] as ErDiagram
const base = () => ({ ...newProject('P') })

const SHOP = {
  diagram: 'ER図1',
  tables: [
    {
      name: '顧客',
      physical: 'customers',
      columns: [
        { name: 'ID', physical: 'id', type: 'BIGINT', pk: true, identity: true },
        { name: '氏名', physical: 'name', type: 'VARCHAR(100)', not_null: true },
      ],
    },
    {
      name: '注文',
      physical: 'orders',
      columns: [
        { name: 'ID', physical: 'id', type: 'BIGINT', pk: true },
        { name: '顧客ID', physical: 'customer_id', type: 'BIGINT', not_null: true },
        { name: '金額', physical: 'amount', type: 'DECIMAL(10,2)' },
      ],
      foreign_keys: [{ columns: ['customer_id'], ref_table: 'customers', ref_columns: ['id'], on_delete: 'CASCADE' }],
    },
  ],
}

describe('tools', () => {
  it('adds tables with keys to an ER diagram, places them, and draws the line of the key', () => {
    const r = runTool(base(), 'er_apply', SHOP)
    expect(r.isError).toBeUndefined()
    expect(r.project.entities.map((e) => e.physicalName).slice(-2)).toEqual(['customers', 'orders'])
    const orders = r.project.entities.find((e) => e.physicalName === 'orders')!
    expect(orders.foreignKeys).toHaveLength(1)
    expect(orders.columns.find((c) => c.physicalName === 'customer_id')).toMatchObject({ fk: true, notNull: true })
    expect(orders.columns.find((c) => c.physicalName === 'amount')).toMatchObject({ type: 'DECIMAL', length: '10,2' })
    expect(er(r.project).placements).toHaveLength(2)
    expect(er(r.project).relations).toHaveLength(1)
  })
  it('changes a table it finds again, keeping the identity of its columns', () => {
    const a = runTool(base(), 'er_apply', SHOP).project
    const idBefore = a.entities.find((e) => e.physicalName === 'customers')!.columns[0].id
    const b = runTool(a, 'er_apply', {
      diagram: 'ER図1',
      tables: [
        {
          physical: 'customers',
          columns: [
            { physical: 'id', type: 'BIGINT', pk: true },
            { physical: 'email', type: 'VARCHAR(200)' },
          ],
        },
      ],
    })
    const c = b.project.entities.find((e) => e.physicalName === 'customers')!
    expect(c.logicalName).toBe('顧客')
    expect(c.columns.map((x) => x.physicalName)).toEqual(['id', 'email'])
    expect(c.columns[0].id).toBe(idBefore)
    expect(er(b.project).placements).toHaveLength(2)
  })
  it('draws a relation line with its multiplicity, and no key column', () => {
    const tables = [
      { name: '顧客', physical: 'customers', columns: [{ physical: 'id', type: 'BIGINT', pk: true }] },
      { name: '注文', physical: 'orders', columns: [{ physical: 'id', type: 'BIGINT', pk: true }] },
    ]
    const a = runTool(base(), 'er_apply', { diagram: 'ER図1', tables, relations: [{ from: 'customers', to: '注文', from_end: 'one', to_end: 'many', label: '発注' }] })
    expect(a.isError).toBeUndefined()
    const rel = er(a.project).relations
    expect(rel).toHaveLength(1)
    expect(rel[0]).toMatchObject({ type: '1-n', fromKind: 'one', toKind: 'many', label: '発注' })
    expect(rel[0].fkId).toBeUndefined()
    expect(a.project.entities.find((e) => e.physicalName === 'orders')!.columns.map((c) => c.physicalName)).toEqual(['id'])
    // The same pair again changes the line (here to 0 or 1 : 1 or more), it does not add another.
    const b = runTool(a.project, 'er_apply', { diagram: 'ER図1', relations: [{ from: 'orders', to: 'customers', from_end: 'one-many', to_end: 'zero-one' }] })
    expect(er(b.project).relations).toHaveLength(1)
    expect(er(b.project).relations[0]).toMatchObject({ from: a.project.entities.find((e) => e.physicalName === 'orders')!.id, fromKind: 'one-many', toKind: 'zero-one', label: '発注' })
    const c = runTool(b.project, 'er_apply', { diagram: 'ER図1', remove_relations: [{ from: 'customers', to: 'orders' }] })
    expect(er(c.project).relations).toHaveLength(0)
  })
  it('draws the line of a key that names its parent by the logical name, and warns when no line can be drawn', () => {
    const t = (physical: string, name: string, fk?: Record<string, unknown>) => ({ physical, name, columns: [{ physical: 'id', pk: true }, { physical: 'ref_id' }], ...(fk ? { foreign_keys: [fk] } : {}) })
    const a = runTool(base(), 'er_apply', { diagram: 'ER図1', tables: [t('customers', '顧客'), t('orders', '注文', { columns: ['ref_id'], ref_table: '顧客', ref_columns: ['id'] })] })
    expect(er(a.project).relations).toHaveLength(1)
    expect(JSON.parse(a.output).warnings).toBeUndefined()
    const b = runTool(base(), 'er_apply', { diagram: 'ER図1', tables: [t('orders', '注文', { columns: ['ref_id'], ref_table: 'nothing', ref_columns: ['id'] })] })
    expect(er(b.project).relations).toHaveLength(0)
    expect(JSON.parse(b.output).warnings[0]).toContain('does not exist')
  })
  it('refuses a relation between tables that are not in the diagram or with an unknown end', () => {
    expect(runTool(base(), 'er_apply', { diagram: 'ER図1', relations: [{ from: 'a', to: 'b', from_end: 'one', to_end: 'many' }] }).isError).toBe(true)
    const tables = [
      { physical: 'a', columns: [{ physical: 'id', pk: true }] },
      { physical: 'b', columns: [{ physical: 'id', pk: true }] },
    ]
    expect(runTool(base(), 'er_apply', { diagram: 'ER図1', tables, relations: [{ from: 'a', to: 'b', from_end: 'lots', to_end: 'many' }] }).isError).toBe(true)
  })
  it('refuses a key that names a column the table does not have, and a diagram of another kind', () => {
    expect(
      runTool(base(), 'er_apply', { diagram: 'ER図1', tables: [{ physical: 't', columns: [{ physical: 'id' }], foreign_keys: [{ columns: ['nope'], ref_table: 'x', ref_columns: ['id'] }] }] }).isError,
    ).toBe(true)
    const withClass = runTool(base(), 'create_diagram', { type: 'class', name: 'C' }).project
    expect(runTool(withClass, 'er_apply', { diagram: 'C', tables: [] }).isError).toBe(true)
  })
  it('deletes a table with its place and lines', () => {
    const a = runTool(base(), 'er_apply', SHOP).project
    const b = runTool(a, 'er_apply', { diagram: 'ER図1', remove_tables: ['orders'] }).project
    expect(b.entities.some((e) => e.physicalName === 'orders')).toBe(false)
    expect(er(b).relations).toHaveLength(0)
  })
  it('draws a class diagram: classes by name, relations between them, laid out', () => {
    const p = runTool(base(), 'create_diagram', { type: 'class', name: '設計' }).project
    const r = runTool(p, 'class_apply', {
      diagram: '設計',
      classes: [
        { name: 'Order', attributes: ['- id: Long', '- total: Money'], operations: ['+ place(): void'] },
        { name: 'OrderLine', attributes: ['- qty: int'] },
        { name: 'Payment', kind: 'abstract' },
        { name: 'CardPayment' },
      ],
      relations: [
        { from: 'Order', to: 'OrderLine', type: 'composition', from_mult: '1', to_mult: '1..*' },
        { from: 'CardPayment', to: 'Payment', type: 'inheritance' },
      ],
    })
    expect(r.isError).toBeUndefined()
    const d = r.project.diagrams[1] as ClassDiagram
    expect(d.classes.map((c) => c.name)).toEqual(['Order', 'OrderLine', 'Payment', 'CardPayment'])
    expect(d.classes[0].attributes).toBe('- id: Long\n- total: Money')
    expect(d.relations).toHaveLength(2)
    expect(new Set(d.classes.map((c) => `${c.x},${c.y}`)).size).toBe(4)
    expect(runTool(r.project, 'class_apply', { diagram: '設計', relations: [{ from: 'Order', to: 'Ghost' }] }).isError).toBe(true)
    const gone = runTool(r.project, 'class_apply', { diagram: '設計', remove_classes: ['OrderLine'] }).project.diagrams[1] as ClassDiagram
    expect(gone.classes).toHaveLength(3)
    expect(gone.relations).toHaveLength(1)
  })
  it('lists and reads diagrams as text', () => {
    const p = runTool(base(), 'er_apply', SHOP).project
    expect(JSON.parse(runTool(p, 'list_diagrams', {}).output)[0]).toMatchObject({ type: 'er', name: 'ER図1' })
    expect(runTool(p, 'read_diagram', { diagram: 'ER図1' }).output).toContain('customers')
    expect(runTool(p, 'nope', {}).isError).toBe(true)
  })
  it('hands the design on to the next phase: docs and rules in read_project / read_diagram, written by set_doc', () => {
    let p = runTool(base(), 'er_apply', SHOP).project
    p = { ...p, rules: '物理名はsnake_case' }
    const none = runTool(p, 'set_doc', { diagram: 'ER図1', object: 'ghost', markdown: 'x' })
    expect(none.isError).toBe(true)
    p = runTool(p, 'set_doc', { diagram: 'ER図1', object: 'customers', markdown: '## 検証\n- 氏名は100文字まで' }).project
    p = runTool(p, 'set_doc', { diagram: 'ER図1', object: '', markdown: '顧客を管理する図' }).project
    const d = runTool(p, 'read_diagram', { diagram: 'ER図1' }).output
    expect(d).toContain('氏名は100文字まで')
    expect(d).toContain('顧客を管理する図')
    expect(d).not.toContain('# 無題')
    const all = runTool(p, 'read_project', { purpose: 'test' }).output
    expect(all).toContain('Purpose: test')
    expect(all).toContain('物理名はsnake_case')
    expect(all).toContain('氏名は100文字まで')
    expect(runTool(p, 'read_project', { diagrams: ['ghost'] }).isError).toBe(true)
    const cleared = runTool(p, 'set_doc', { diagram: 'ER図1', object: 'customers', markdown: '' }).project
    expect(runTool(cleared, 'read_diagram', { diagram: 'ER図1' }).output).not.toContain('氏名は100文字まで')
  })
  it('checks a plugin the AI wrote like a plugin file, and the code too', () => {
    const ok = { id: 'local.csv-dict', name: 'データ辞書', label: 'CSV', target: 'project', code: 'function run(input){ return { type: "text", text: input.entities.length + "" } }' }
    expect(pluginFromProposal(ok)).toMatchObject({ id: 'local.csv-dict', permissions: [], apiVersion: 1 })
    expect(() => pluginFromProposal({ ...ok, code: 'var x = 1' })).toThrow(/run/)
    expect(() => pluginFromProposal({ ...ok, code: 'function run(input){ return {' })).toThrow(/syntax/)
    expect(() => pluginFromProposal({ ...ok, id: 'x' })).toThrow()
    expect(() => pluginFromProposal({ ...ok, target: 'moon' })).toThrow()
    expect(runTool(base(), 'propose_plugin', ok).project).toBeTruthy()
    expect(runTool(base(), 'propose_plugin', { ...ok, code: '' }).isError).toBe(true)
  })
  it('every tool has a name and a schema', () => {
    for (const t of TOOLS) expect(t.input_schema).toMatchObject({ type: 'object' })
  })
})

const stream = (lines: string[]) => new Response(new ReadableStream({ start: (c) => (c.enqueue(new TextEncoder().encode(lines.join('\n\n') + '\n\n')), c.close()) }), { status: 200 })

describe('services', () => {
  it('reads server-sent events across chunks', async () => {
    const body = new ReadableStream({
      start(c) {
        const e = new TextEncoder()
        c.enqueue(e.encode('data: {"a"'))
        c.enqueue(e.encode(':1}\n\ndata: [DONE]\n\n'))
        c.close()
      },
    })
    const out: string[] = []
    for await (const d of events(new Response(body))) out.push(d)
    expect(out).toEqual(['{"a":1}', '[DONE]'])
  })
  it('reads an Anthropic stream: text and a tool call in pieces', async () => {
    const sse = (o: unknown) => `event: x\ndata: ${JSON.stringify(o)}`
    const f = (() =>
      Promise.resolve(
        stream([
          sse({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } }),
          sse({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: '描きます' } }),
          sse({ type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'tu_1', name: 'list_diagrams' } }),
          sse({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"a"' } }),
          sse({ type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: ':1}' } }),
          sse({ type: 'message_delta', delta: { stop_reason: 'tool_use' } }),
        ]),
      )) as any
    const seen: string[] = []
    const t = await turn({ provider: 'anthropic', key: 'k', model: 'm' }, 's', [{ kind: 'user', text: 'hi' }], TOOLS, (d) => seen.push(d), undefined, f)
    expect(t).toMatchObject({ text: '描きます', cut: false, calls: [{ id: 'tu_1', name: 'list_diagrams', input: { a: 1 } }] })
    expect(seen).toEqual(['描きます'])
  })
  it('reads a DeepSeek stream: text and a tool call in pieces', async () => {
    const sse = (o: unknown) => `data: ${typeof o === 'string' ? o : JSON.stringify(o)}`
    let sent: any
    const f = ((_: string, init: RequestInit) => {
      sent = { headers: init.headers, body: JSON.parse(String(init.body)) }
      return Promise.resolve(
        stream([
          sse({ choices: [{ delta: { content: 'こんにちは' } }] }),
          sse({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'read_diagram', arguments: '{"diagr' } }] } }] }),
          sse({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'am":"x"}' } }] }, finish_reason: 'tool_calls' }] }),
          sse('[DONE]'),
        ]),
      )
    }) as any
    const t = await turn({ provider: 'deepseek', key: 'sk-d', model: 'deepseek-chat' }, 'sys', [{ kind: 'user', text: 'hi' }], TOOLS, () => {}, undefined, f)
    expect(t.calls).toEqual([{ id: 'c1', name: 'read_diagram', input: { diagram: 'x' }, broken: false }])
    expect(t.text).toBe('こんにちは')
    expect(sent.headers.authorization).toBe('Bearer sk-d')
    expect(sent.body.tools[0]).toMatchObject({ type: 'function', function: { name: 'list_diagrams' } })
    expect(sent.body.messages[0]).toEqual({ role: 'system', content: 'sys' })
  })
  // The services that speak the OpenAI-style API: where each is called, and how the length of an answer is limited.
  const sse = (o: unknown) => `data: ${typeof o === 'string' ? o : JSON.stringify(o)}`
  const openaiStyleCall = async (ep: any) => {
    let sent: any
    const f = (async (url: string, init: any) => {
      sent = { url, body: JSON.parse(init.body), headers: init.headers }
      return stream([sse({ choices: [{ delta: { content: 'ok' }, finish_reason: 'stop' }] }), sse('[DONE]')])
    }) as any
    await turn(ep, 'sys', [{ kind: 'user', text: 'hi' }], TOOLS, () => {}, undefined, f)
    return sent
  }
  it.each([
    ['openai', 'https://api.openai.com/v1/chat/completions', 'max_completion_tokens'],
    ['gemini', 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', 'max_tokens'],
    ['mistral', 'https://api.mistral.ai/v1/chat/completions', 'max_tokens'],
    ['xai', 'https://api.x.ai/v1/chat/completions', 'max_tokens'],
    ['groq', 'https://api.groq.com/openai/v1/chat/completions', 'max_tokens'],
    ['openrouter', 'https://openrouter.ai/api/v1/chat/completions', 'max_tokens'],
  ])('talks to %s', async (provider, url, limit) => {
    const sent = await openaiStyleCall({ provider, key: 'k1', model: 'm1' })
    expect(sent.url).toBe(url)
    expect(sent.headers.authorization).toBe('Bearer k1')
    expect(sent.body.model).toBe('m1')
    expect(sent.body[limit]).toBe(8192)
    expect(Object.keys(sent.body)).not.toContain(limit === 'max_tokens' ? 'max_completion_tokens' : 'max_tokens')
  })
  it('talks to an address of your own, with or without the path', async () => {
    expect((await openaiStyleCall({ provider: 'custom', key: 'none', model: 'llama3', baseUrl: 'http://localhost:11434/v1/' })).url).toBe('http://localhost:11434/v1/chat/completions')
    expect((await openaiStyleCall({ provider: 'custom', key: 'none', model: 'llama3', baseUrl: 'http://localhost:11434/v1/chat/completions' })).url).toBe('http://localhost:11434/v1/chat/completions')
    await expect(openaiStyleCall({ provider: 'custom', key: 'none', model: 'llama3' })).rejects.toThrow()
  })
  it('reads several tool calls from a service that leaves out the index', async () => {
    const f = (async () =>
      stream([
        sse({ choices: [{ delta: { tool_calls: [{ id: 'a', function: { name: 'list_diagrams', arguments: '{}' } }] } }] }),
        sse({ choices: [{ delta: { tool_calls: [{ id: 'b', function: { name: 'read_diagram', arguments: '{"diagr' } }] } }] }),
        sse({ choices: [{ delta: { tool_calls: [{ function: { arguments: 'am":"x"}' } }] }, finish_reason: 'tool_calls' }] }),
        sse('[DONE]'),
      ])) as any
    const t = await turn({ provider: 'gemini', key: 'k', model: 'm' }, 's', [{ kind: 'user', text: 'hi' }], TOOLS, () => {}, undefined, f)
    expect(t.calls).toEqual([
      { id: 'a', name: 'list_diagrams', input: {}, broken: false },
      { id: 'b', name: 'read_diagram', input: { diagram: 'x' }, broken: false },
    ])
  })
  it("keeps the conversation in each service's form", () => {
    const items: Item[] = [
      { kind: 'user', text: 'u' },
      {
        kind: 'assistant',
        text: 'a',
        calls: [
          { id: 't1', name: 'list_diagrams', input: {} },
          { id: 't2', name: 'read_diagram', input: { diagram: 'x' } },
        ],
      },
      { kind: 'tool', id: 't1', name: 'list_diagrams', output: 'o1' },
      { kind: 'tool', id: 't2', name: 'read_diagram', output: 'o2', isError: true },
    ]
    const a = wire.anthropicMessages(items)
    expect(a).toHaveLength(3)
    expect(a[2].content).toEqual([
      { type: 'tool_result', tool_use_id: 't1', content: 'o1' },
      { type: 'tool_result', tool_use_id: 't2', content: 'o2', is_error: true },
    ])
    const d = wire.openaiMessages('sys', items)
    expect(d.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'tool', 'tool'])
    expect(d[2].tool_calls[0]).toEqual({ id: 't1', type: 'function', function: { name: 'list_diagrams', arguments: '{}' } })
  })
})

describe('agent', () => {
  it('calls tools until the answer needs none, changing the working copy', async () => {
    const answers = [
      { content: [{ type: 'tool_use', id: 'a', name: 'er_apply', input: SHOP }], stop: 'tool_use' },
      { content: [{ type: 'text', text: '描きました' }], stop: 'end_turn' },
    ]
    let n = 0
    const f = (() => {
      const a = answers[n++]
      const lines: string[] = []
      a.content.forEach((b: any, i: number) => {
        if (b.type === 'text')
          lines.push(
            `data: ${JSON.stringify({ type: 'content_block_start', index: i, content_block: { type: 'text' } })}`,
            `data: ${JSON.stringify({ type: 'content_block_delta', index: i, delta: { type: 'text_delta', text: b.text } })}`,
          )
        else
          lines.push(
            `data: ${JSON.stringify({ type: 'content_block_start', index: i, content_block: { type: 'tool_use', id: b.id, name: b.name } })}`,
            `data: ${JSON.stringify({ type: 'content_block_delta', index: i, delta: { type: 'input_json_delta', partial_json: JSON.stringify(b.input) } })}`,
          )
      })
      return Promise.resolve(stream(lines))
    }) as any
    const seen: string[] = []
    const r = await runAgent({
      endpoint: { provider: 'anthropic', key: 'k', model: 'm' },
      history: [{ kind: 'user', text: 'ECを設計して' }],
      project: base(),
      activeId: null,
      onItems: () => {},
      onProject: () => {},
      onEvent: (e) => e.type === 'tool' && seen.push(`${e.name}:${e.isError}`),
      fetchImpl: f,
    })
    expect(seen).toEqual(['er_apply:false'])
    expect(r.project.entities.some((e) => e.physicalName === 'orders')).toBe(true)
    expect(r.items.map((i) => i.kind)).toEqual(['user', 'assistant', 'tool', 'assistant'])
  })
})

import type { ActivityDiagram, SequenceDiagram, StateDiagram, UcDiagram } from '../types'
import { layers } from './uml'

const make = (type: string, name: string) => runTool(base(), 'create_diagram', { type, name }).project
const lastOf = <T>(p: Project) => p.diagrams[p.diagrams.length - 1] as unknown as T

describe('sequence diagrams', () => {
  const LOGIN = {
    diagram: 'ログイン',
    participants: [{ name: '利用者', kind: 'actor' }, 'Web', 'DB'],
    messages: [
      { from: '利用者', to: 'Web', label: 'login(id, pw)' },
      { from: 'Web', to: 'DB', label: 'find(id)' },
      { from: 'DB', to: 'Web', label: 'user', kind: 'return' },
      { from: 'Web', to: '利用者', label: 'ok', kind: 'return' },
    ],
    fragments: [{ op: 'alt', from_message: 2, to_message: 4, guards: ['IDあり', 'IDなし'], operand_starts: [4] }],
  }
  it('writes participants, messages in order and a fragment around some of them', () => {
    const r = runTool(make('sequence', 'ログイン'), 'sequence_apply', LOGIN)
    expect(r.isError).toBeUndefined()
    const d = lastOf<SequenceDiagram>(r.project)
    expect(d.participants.map((x) => [x.name, x.kind, x.x])).toEqual([
      ['利用者', 'actor', 0],
      ['Web', 'participant', 220],
      ['DB', 'participant', 440],
    ])
    expect(d.messages.map((m) => m.kind)).toEqual(['sync', 'sync', 'return', 'return'])
    expect(d.fragments).toHaveLength(1)
    expect(d.fragments[0]).toMatchObject({ op: 'alt', start: d.messages[1].id, end: d.messages[3].id })
    expect(d.fragments[0].operands).toEqual([{ guard: 'IDあり' }, { guard: 'IDなし', start: d.messages[3].id }])
  })
  it('keeps what matches when it is written again, and refuses what does not fit', () => {
    const a = runTool(make('sequence', 'ログイン'), 'sequence_apply', LOGIN).project
    const idWeb = lastOf<SequenceDiagram>(a).participants[1].id
    const b = runTool(a, 'sequence_apply', { ...LOGIN, messages: [...LOGIN.messages, { from: 'Web', to: 'Web', label: 'log()' }] }).project
    expect(lastOf<SequenceDiagram>(b).participants[1].id).toBe(idWeb)
    expect(lastOf<SequenceDiagram>(b).messages).toHaveLength(5)
    expect(lastOf<SequenceDiagram>(b).messages[0].id).toBe(lastOf<SequenceDiagram>(a).messages[0].id)
    expect(runTool(a, 'sequence_apply', { ...LOGIN, messages: [{ from: 'Ghost', to: 'Web' }] }).isError).toBe(true)
    expect(runTool(a, 'sequence_apply', { ...LOGIN, fragments: [{ op: 'alt', from_message: 3, to_message: 99 }] }).isError).toBe(true)
  })
})

describe('use case diagrams', () => {
  const SHOP = {
    diagram: '注文',
    boundary: '注文システム',
    actors: [{ name: '顧客' }, { name: '決済サービス', kind: 'system' }],
    use_cases: [
      { name: '注文する', primary_actor: '顧客', secondary_actors: ['決済サービス'], basic_flow: ['1. 顧客が商品を選ぶ', '2. システムが金額を表示する'] },
      { name: '支払う' },
      { name: '在庫を確認する' },
    ],
    links: [
      { from: '注文する', to: '支払う', type: 'include' },
      { from: '在庫を確認する', to: '注文する', type: 'extend' },
    ],
  }
  it('adds actors and use cases to the project, links them, frames them and lays them out', () => {
    const r = runTool(make('usecase', '注文'), 'usecase_apply', SHOP)
    expect(r.isError).toBeUndefined()
    expect(r.project.actors.map((a) => a.name)).toEqual(['顧客', '決済サービス'])
    expect(r.project.useCases.map((u) => u.code)).toEqual(['UC-001', 'UC-002', 'UC-003'])
    expect(r.project.useCases[0]).toMatchObject({ primaryActorId: r.project.actors[0].id, secondaryActorIds: [r.project.actors[1].id], basicFlow: '1. 顧客が商品を選ぶ\n2. システムが金額を表示する' })
    const d = lastOf<UcDiagram>(r.project)
    expect(d.ucPlacements).toHaveLength(5)
    expect(d.ucLinks.map((l) => l.type).sort()).toEqual(['association', 'association', 'extend', 'include'])
    expect(d.boundaries).toHaveLength(1)
    expect(d.boundaries[0].name).toBe('注文システム')
    expect(new Set(d.ucPlacements.map((q) => `${q.x},${q.y}`)).size).toBe(5)
  })
  it('changes by name without duplicating, refuses a wrong line, and removes with the lines', () => {
    const a = runTool(make('usecase', '注文'), 'usecase_apply', SHOP).project
    const b = runTool(a, 'usecase_apply', { diagram: '注文', use_cases: [{ name: '注文する', summary: '商品を注文する' }] }).project
    expect(b.useCases).toHaveLength(3)
    expect(b.useCases[0].summary).toBe('商品を注文する')
    expect(b.useCases[0].basicFlow).toContain('顧客')
    expect(runTool(a, 'usecase_apply', { diagram: '注文', links: [{ from: '顧客', to: '決済サービス', type: 'include' }] }).isError).toBe(true)
    expect(runTool(a, 'usecase_apply', { diagram: '注文', use_cases: [{ name: 'x', primary_actor: '幽霊' }] }).isError).toBe(true)
    const c = runTool(a, 'usecase_apply', { diagram: '注文', remove_use_cases: ['支払う'] }).project
    expect(c.useCases.map((u) => u.name)).toEqual(['注文する', '在庫を確認する'])
    expect(lastOf<UcDiagram>(c).ucLinks.every((l) => l.type !== 'include')).toBe(true)
  })
})

describe('activity diagrams', () => {
  const FLOW = {
    diagram: '注文処理',
    nodes: [
      { key: 's', kind: 'start' },
      { key: 'rec', label: '注文を受ける' },
      { key: 'chk', kind: 'decision', label: '在庫あり?' },
      { key: 'ship', label: '出荷する' },
      { key: 'wait', label: '入荷を待つ' },
      { key: 'e', kind: 'end' },
    ],
    flows: [
      { from: 's', to: 'rec' },
      { from: 'rec', to: 'chk' },
      { from: 'chk', to: 'ship', guard: 'はい' },
      { from: 'chk', to: 'wait', guard: 'いいえ' },
      { from: 'wait', to: 'chk' },
      { from: 'ship', to: 'e' },
    ],
  }
  it('writes nodes and flows and lays them out top to bottom, with a loop going back', () => {
    const r = runTool(make('activity', '注文処理'), 'activity_apply', FLOW)
    expect(r.isError).toBeUndefined()
    const d = lastOf<ActivityDiagram>(r.project)
    expect(d.nodes).toHaveLength(6)
    expect(d.flows).toHaveLength(6)
    const y = (label: string, kind = 'action') => d.nodes.find((n) => n.label === label && n.kind === kind)!.y
    expect(y('注文を受ける')).toBeLessThan(y('在庫あり?', 'decision'))
    expect(y('在庫あり?', 'decision')).toBeLessThan(y('出荷する'))
    expect(d.flows.find((f) => f.guard === 'いいえ')).toBeTruthy()
    expect(new Set(d.nodes.map((n) => `${n.x},${n.y}`)).size).toBe(6)
  })
  it('puts nodes in swimlanes, and chains the nodes when no flows are given', () => {
    const r = runTool(make('activity', 'A'), 'activity_apply', {
      diagram: 'A',
      lanes: ['顧客', '店舗'],
      nodes: [
        { key: 'a', label: '注文する', lane: '顧客' },
        { key: 'b', label: '出荷する', lane: '店舗' },
      ],
    })
    const d = lastOf<ActivityDiagram>(r.project)
    expect(d.lanes.map((l) => l.name)).toEqual(['顧客', '店舗'])
    expect(d.flows).toHaveLength(1)
    const [a, b] = d.nodes
    expect(a.x).toBeGreaterThanOrEqual(d.lanes[0].x)
    expect(a.x).toBeLessThan(d.lanes[0].x + d.lanes[0].w)
    expect(b.x).toBeGreaterThanOrEqual(d.lanes[1].x)
    expect(runTool(r.project, 'activity_apply', { diagram: 'A', nodes: [{ key: 'a', lane: '誰か' }], lanes: ['顧客'] }).isError).toBe(true)
    expect(runTool(r.project, 'activity_apply', { diagram: 'A', nodes: [{ key: 'a' }], flows: [{ from: 'a', to: 'zzz' }] }).isError).toBe(true)
  })
})

describe('state diagrams', () => {
  it('writes states and transitions, with the start and end marks', () => {
    const r = runTool(make('state', '注文状態'), 'state_apply', {
      diagram: '注文状態',
      states: [{ name: '受付', activities: ['entry / 在庫を引き当てる'] }, { name: '出荷済' }, { name: 'キャンセル' }],
      transitions: [
        { from: '[*]', to: '受付' },
        { from: '受付', to: '出荷済', trigger: '出荷', guard: '在庫あり', action: '伝票を出す' },
        { from: '受付', to: 'キャンセル', trigger: '取消' },
        { from: '出荷済', to: '[*]' },
      ],
    })
    expect(r.isError).toBeUndefined()
    const d = lastOf<StateDiagram>(r.project)
    expect(d.states.map((s) => s.kind).sort()).toEqual(['final', 'initial', 'state', 'state', 'state'])
    expect(d.transitions).toHaveLength(4)
    expect(d.transitions.find((t) => t.trigger === '出荷')).toMatchObject({ guard: '在庫あり', action: '伝票を出す' })
    expect(new Set(d.states.map((s) => `${s.x},${s.y}`)).size).toBe(5)
    expect(d.states.find((s) => s.name === '受付')!.activities).toBe('entry / 在庫を引き当てる')
    expect(runTool(r.project, 'state_apply', { diagram: '注文状態', states: [{ name: 'A' }], transitions: [{ from: 'A', to: 'B' }] }).isError).toBe(true)
  })
})

describe('layers', () => {
  it('ranks by the longest way and ignores a line that closes a loop', () => {
    const ids = ['a', 'b', 'c', 'd'].map((id) => ({ id }))
    expect(
      layers(ids, [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
        { from: 'a', to: 'c' },
        { from: 'c', to: 'a' },
        { from: 'c', to: 'd' },
      ]),
    ).toEqual([['a'], ['b'], ['c'], ['d']])
    expect(layers(ids, [])).toEqual([['a', 'b', 'c', 'd']])
  })
})

describe('chat history and rules', () => {
  it('titles a chat by the first line of the first message', () => {
    expect(titleOf([{ kind: 'user', text: '在庫管理を設計したい\n倉庫ごと' }])).toBe('在庫管理を設計したい')
  })
  it('drops what was cut off between a call and its result', () => {
    const call = { id: 'c1', name: 'er_apply', input: {} }
    const ok: Item[] = [{ kind: 'user', text: 'a' }, { kind: 'assistant', text: 'x', calls: [call] }, { kind: 'tool', id: 'c1', name: 'er_apply', output: 'ok' }, { kind: 'assistant', text: 'done', calls: [] }]
    expect(repairItems(ok)).toEqual(ok)
    expect(repairItems([...ok.slice(0, 2)])).toEqual([ok[0]].slice(0, 0))
    expect(repairItems([...ok, { kind: 'user', text: 'next' }])).toEqual(ok)
  })
  it('adds the project rules to the system prompt', () => {
    expect(rulesPrompt(undefined)).toBe('')
    expect(rulesPrompt('  ')).toBe('')
    const r = rulesPrompt('table names in snake_case')
    expect(systemPrompt({ name: 'P', diagrams: [] } as any, null, r)).toContain('table names in snake_case')
  })
  it('keeps the rules of a project when it is read, capped, and drops empty ones', () => {
    const p = newProject('P')
    expect(migrate({ ...p, rules: 'snake_case' }).rules).toBe('snake_case')
    expect(migrate({ ...p, rules: 'x'.repeat(MAX_RULES + 5) }).rules).toHaveLength(MAX_RULES)
    expect('rules' in migrate({ ...p, rules: '  ' })).toBe(false)
    expect('rules' in migrate({ ...p, rules: 5 })).toBe(false)
  })
})
