import { describe, expect, it } from 'vitest'
import { newEntity } from '../diagrams/er/model'
import { sampleProject } from '../sample'
import { BUILTIN } from './builtin'
import { buildInput } from './convert'
import type { PluginAction, PluginResult } from './types'
import { parsePackage, parseResult } from './validate'

const ddl = BUILTIN[0].pkg
const fromB64 = (b: string) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0))
// Same contract as the sandbox: the code defines a global run(input).
const runLocal = (code: string, input: unknown) => new Function(`${code}\nreturn run`)()(input) as PluginResult

const valid = {
  id: 'com.example.x',
  name: 'X',
  version: '1.0.0',
  apiVersion: 1,
  permissions: [],
  contributes: [{ target: 'entity', id: 'a', label: 'A' }],
  code: 'function run(){return {type:"text",text:"x"}}',
}

describe('plugin package', () => {
  it('accepts a valid package', () => {
    expect(parsePackage(valid).contributes[0]).toMatchObject({ target: 'entity', id: 'a' })
  })
  it('rejects bad input with a readable message', () => {
    expect(() => parsePackage({ ...valid, apiVersion: 2 })).toThrow('apiVersion')
    expect(() => parsePackage({ ...valid, permissions: ['fs'] })).toThrow('未対応の権限')
    expect(() => parsePackage({ ...valid, contributes: [{ target: 'note', id: 'a', label: 'A' }] })).toThrow('未対応の target')
    expect(() => parsePackage({ ...valid, contributes: [valid.contributes[0], valid.contributes[0]] })).toThrow('重複')
    expect(() => parsePackage({ ...valid, contributes: [{ ...valid.contributes[0], icon: '<script>' }] })).toThrow('icon')
    expect(() => parsePackage({ ...valid, code: '' })).toThrow('code')
    expect(() => parsePackage(null)).toThrow()
  })
  it('accepts system actions with a file and a timeout', () => {
    const a = parsePackage({ ...valid, contributes: [{ target: 'system', id: 'imp', label: 'I', file: { accept: '.sql,.txt' }, timeout: 300 }] }).contributes[0]
    expect(a).toMatchObject({ target: 'system', file: { accept: '.sql,.txt' }, timeout: 300 })
    expect(() => parsePackage({ ...valid, contributes: [{ target: 'system', id: 'imp', label: 'I', timeout: 9999 }] })).toThrow('timeout')
    expect(() => parsePackage({ ...valid, contributes: [{ target: 'system', id: 'imp', label: 'I', file: { accept: '<x>' } }] })).toThrow('file.accept')
  })
  it('cleans import results', () => {
    const r = parseResult({ type: 'import', schemas: ['public'], tables: [{ schema: 'public', name: 't', columns: [{ name: 'id', type: 'INT', pk: true, evil: 1 }] }] })
    expect(r).toMatchObject({ type: 'import', tables: [{ name: 't', kind: 'table', columns: [{ name: 'id', pk: true, notNull: false, comment: '' }] }] })
    expect(() => parseResult({ type: 'import', tables: [{ name: '' , columns: [] }] })).toThrow('テーブル')
  })
  it('checks results', () => {
    expect(parseResult({ type: 'text', text: 'a', language: 'sql' })).toMatchObject({ type: 'text' })
    expect(() => parseResult({ type: 'text' })).toThrow()
    expect(() => parseResult('x')).toThrow()
  })
})

describe('scope: project', () => {
  it('a diagram-header action with scope project covers every table and reports target project', () => {
    const p = sampleProject()
    const d = p.diagrams.find((x) => x.type === 'er')!
    const input = buildInput({ ...p, diagrams: p.diagrams.map((x) => (x.id === d.id ? { ...d, placements: [] } : x)) }, d, { target: 'diagram', scope: 'project', id: 'x', label: '' })
    expect(input.target).toBe('project')
    expect(input.entities.length).toBe(p.entities.filter((e) => e.kind !== 'sequence').length)
  })
  it('rejects scope on other targets', () => {
    expect(() => parsePackage({ ...valid, contributes: [{ target: 'entity', id: 'a', label: 'A', scope: 'project' }] })).toThrow('scope')
    expect(parsePackage({ ...valid, contributes: [{ target: 'diagram', id: 'a', label: 'A', scope: 'project' }] }).contributes[0]).toMatchObject({ scope: 'project' })
  })
})

describe('input for plugins', () => {
  const project = sampleProject()
  const diagram = project.diagrams.find((d) => d.type === 'er')!
  const act = (target: PluginAction['target']): PluginAction => ({ target, id: 'ddl', label: 'x' })
  it('passes selected tables as plain JSON', () => {
    const id = project.entities[0].id
    const input = buildInput(project, diagram, act('entity'), { entityIds: [id] })
    expect(input).toMatchObject({ apiVersion: 1, target: 'entity', entity: { id } })
    expect(JSON.parse(JSON.stringify(input))).toEqual(input)
  })
  it('passes every table for project actions', () => {
    expect(buildInput(project, diagram, act('project')).entities).toHaveLength(project.entities.length)
  })
})

describe('built-in PostgreSQL DDL plugin', () => {
  const project = sampleProject()
  const diagram = project.diagrams.find((d) => d.type === 'er')!
  it('writes CREATE TABLE with keys, NOT NULL and comments', () => {
    const e = project.entities[0]
    const r = runLocal(ddl.code, buildInput(project, diagram, ddl.contributes[0], { entityIds: [e.id] }))
    expect(r.type === 'text' && r.text).toContain(`CREATE TABLE ${e.physicalName} (`)
    expect(r.type === 'text' && r.text).toContain('PRIMARY KEY')
    expect(r.type === 'text' && r.text).toContain('COMMENT ON COLUMN')
  })
  it('adds foreign keys after the tables, from imported references', () => {
    const input = buildInput(project, diagram, ddl.contributes[2])
    const a = input.entities[0]
    a.foreignKeys = [{ id: 'k', name: 'fk_a', columns: [a.columns[0].physicalName], ref: { schema: 'public', table: 'other', columns: ['id'] }, onDelete: 'CASCADE', onUpdate: '', identifying: false }]
    const r = runLocal(ddl.code, input)
    const text = r.type === 'text' ? r.text : ''
    expect(text.indexOf('ALTER TABLE')).toBeGreaterThan(text.lastIndexOf('CREATE TABLE'))
    expect(text).toContain('CONSTRAINT fk_a FOREIGN KEY')
    expect(text).toContain('REFERENCES public.other (id) ON DELETE CASCADE')
  })
  it('quotes odd names and doubles quotes in comments', () => {
    const r = runLocal(ddl.code, {
      apiVersion: 1,
      action: 'ddl',
      target: 'entity',
      project: { name: 'p' },
      diagram: null,
      entities: [{ id: '1', kind: 'table', schema: '', logicalName: '', physicalName: 'Order Item', comment: "it's", columns: [{ id: 'c', logicalName: '', physicalName: 'id', type: 'BIGINT', length: '', pk: true, fk: false, notNull: false, comment: '' }], relations: [] }],
    })
    const text = r.type === 'text' ? r.text : ''
    expect(text).toContain('CREATE TABLE "Order Item"')
    expect(text).toContain("IS 'it''s'")
  })
  it('writes ADD COLUMN for a column', () => {
    const e = project.entities[0]
    const c = e.columns[0]
    const r = runLocal(ddl.code, buildInput(project, diagram, ddl.contributes[1], { entityIds: [e.id], columnId: c.id }))
    expect(r.type === 'text' && r.text).toMatch(/^ALTER TABLE .* ADD COLUMN /)
  })
})

describe('DDL default values', () => {
  it('writes DEFAULT before NOT NULL', () => {
    const p = sampleProject()
    p.entities[0].columns[1].default = "'x'"
    const out = runLocal(ddl.code, buildInput(p, null, { target: 'project', id: 'project-ddl', label: '' }, {})) as { text: string }
    expect(out.text).toMatch(/DEFAULT 'x'/)
  })
})

describe('DDL constraints', () => {
  it('writes identity, unique, check and indexes', () => {
    const p = sampleProject()
    const e = p.entities[0]
    e.columns[0].identity = true
    e.columns[1].unique = true
    e.columns[1].check = "length(x) > 0"
    e.indexes = [{ id: 'i', name: '', unique: true, columns: [e.columns[0].id, e.columns[1].id] }]
    const out = runLocal(ddl.code, buildInput(p, null, { target: 'project', id: 'project-ddl', label: '' }, {})) as { text: string }
    expect(out.text).toContain('GENERATED BY DEFAULT AS IDENTITY')
    expect(out.text).toMatch(/UNIQUE CHECK \(length\(x\) > 0\)/)
    expect(out.text).toMatch(/CREATE UNIQUE INDEX \S+ ON \S+ \(\S+, \S+\);/)
  })
})

// Reads the stored (uncompressed) entries of a ZIP and checks each CRC.
const entries = (b: Uint8Array) => {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const dec = new TextDecoder()
  const out: Record<string, string> = {}
  let at = 0
  while (dv.getUint32(at, true) === 0x04034b50) {
    const crc = dv.getUint32(at + 14, true)
    const size = dv.getUint32(at + 18, true)
    const n = dv.getUint16(at + 26, true)
    const name = dec.decode(b.subarray(at + 30, at + 30 + n))
    const data = b.subarray(at + 30 + n, at + 30 + n + size)
    let c = 0xffffffff
    for (const x of data) {
      c ^= x
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    expect((c ^ 0xffffffff) >>> 0).toBe(crc)
    out[name] = dec.decode(data)
    at += 30 + n + size
  }
  return out
}

describe('Excel table spec plugin', () => {
  const excel = BUILTIN.find((b) => b.pkg.id === 'jp.ecq.webuml.excel-spec')!.pkg
  const make = () => {
    const p = sampleProject()
    const out = runLocal(excel.code, buildInput(p, p.diagrams[0], excel.contributes[2], {})) as { type: 'file'; filename: string; base64: string; mime: string }
    return { p, out, bytes: fromB64(out.base64) }
  }
  it('returns an .xlsx package with a list sheet and one sheet per table', () => {
    const { p, out, bytes } = make()
    expect(out.filename).toMatch(/テーブル定義書\.xlsx$/)
    const files = entries(bytes)
    expect(Object.keys(files)).toEqual(expect.arrayContaining(['[Content_Types].xml', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']))
    const tables = (p.diagrams[0] as { placements: unknown[] }).placements.length
    expect(Object.keys(files).filter((n) => n.startsWith('xl/worksheets/'))).toHaveLength(tables + 1)
    expect(files['xl/worksheets/sheet2.xml']).toContain('テーブル定義書')
  })
  it('escapes markup in names', () => {
    const p = sampleProject()
    p.entities[0].logicalName = 'A&B <x>'
    const out = runLocal(excel.code, buildInput(p, null, excel.contributes[2], {})) as { base64: string }
    expect(entries(fromB64(out.base64))['xl/worksheets/sheet1.xml']).toContain('A&amp;B &lt;x&gt;')
  })
  it('can write a single selected table', () => {
    const p = sampleProject()
    const e = p.entities[0]
    const out = runLocal(excel.code, buildInput(p, p.diagrams[0], excel.contributes[0], { entityIds: [e.id] })) as { filename: string; base64: string }
    expect(out.filename).toBe(`${e.physicalName}_テーブル定義書.xlsx`)
    expect(Object.keys(entries(fromB64(out.base64))).filter((n) => n.startsWith('xl/worksheets/'))).toHaveLength(2)
  })
})

describe('Excel spec: indexes', () => {
  it('lists the primary key, unique columns and the table indexes', () => {
    const excel = BUILTIN.find((b) => b.pkg.id === 'jp.ecq.webuml.excel-spec')!.pkg
    const p = sampleProject()
    const e = p.entities[0]
    e.columns[0].pk = true
    e.columns[1].unique = true
    e.indexes = [{ id: 'i', name: 'ix_custom', unique: false, columns: [e.columns[1].id] }]
    const out = runLocal(excel.code, buildInput(p, null, excel.contributes[0], { entityIds: [e.id] })) as { base64: string }
    const text = Object.values(entries(fromB64(out.base64))).join('\n')
    expect(text).toContain('インデックス')
    expect(text).toContain('主キー')
    expect(text).toContain('ix_custom')
    expect(text).toContain(`${e.physicalName}_${e.columns[1].physicalName}_key`)
  })
})

describe('sequences in plugins', () => {
  const withSeq = () => {
    const p = sampleProject()
    const mk = (id: string, name: string, comment: string) => ({ ...newEntity('sequence', 1), id, schema: 'public', physicalName: name, comment, sequence: { type: '', start: '1000', increment: '10', min: '', max: '', cache: '', cycle: true } })
    p.entities.push(mk('s1', 'order_no_seq', '受注番号'), mk('s2', 'unused_seq', ''))
    p.entities[0].columns[1].default = "nextval('public.order_no_seq'::regclass)"
    return p
  }
  it('gives a table action only the sequences it uses, a project action all of them', () => {
    const p = withSeq()
    const one = buildInput(p, null, { target: 'entity', id: 'x', label: '' }, { entityIds: [p.entities[0].id] })
    expect(one.sequences.map((q) => q.name)).toEqual(['order_no_seq'])
    expect(buildInput(p, null, { target: 'project', id: 'x', label: '' }, {}).sequences).toHaveLength(2)
  })
  it('writes CREATE SEQUENCE before the tables', () => {
    const p = withSeq()
    const out = runLocal(ddl.code, buildInput(p, null, { target: 'project', id: 'project-ddl', label: '' }, {})) as { text: string }
    expect(out.text).toMatch(/CREATE SEQUENCE public.order_no_seq\n {4}INCREMENT BY 10\n {4}START WITH 1000\n {4}CYCLE;/)
    expect(out.text.indexOf('CREATE SEQUENCE')).toBeLessThan(out.text.indexOf('CREATE TABLE'))
    expect(out.text).toContain("COMMENT ON SEQUENCE public.order_no_seq IS '受注番号';")
  })
  it('adds a sequence sheet to the Excel spec', () => {
    const excel = BUILTIN.find((b) => b.pkg.id === 'jp.ecq.webuml.excel-spec')!.pkg
    const p = withSeq()
    const out = runLocal(excel.code, buildInput(p, null, excel.contributes[2], {})) as { base64: string }
    const files = entries(fromB64(out.base64))
    expect(files['xl/workbook.xml']).toContain('シーケンス')
    expect(Object.values(files).join('\n')).toContain('order_no_seq')
  })
  it('works when only a sequence is selected', () => {
    const p = withSeq()
    const act = { target: 'entity' as const, id: 'x', label: '' }
    const input = buildInput(p, null, act, { entityIds: ['s1'] })
    expect(input.entities).toEqual([])
    const sql = runLocal(ddl.code, input) as { text: string; filename: string }
    expect(sql.text).toContain('CREATE SEQUENCE public.order_no_seq')
    expect(sql.text).not.toContain('CREATE TABLE')
    expect(sql.filename).toBe('order_no_seq.sql')
    const excel = BUILTIN.find((b) => b.pkg.id === 'jp.ecq.webuml.excel-spec')!.pkg
    const out = runLocal(excel.code, input) as { filename: string; base64: string }
    expect(out.filename).toBe('order_no_seq_テーブル定義書.xlsx')
    const files = entries(fromB64(out.base64))
    expect(Object.keys(files).filter((n) => n.startsWith('xl/worksheets/'))).toHaveLength(1)
    expect(files['xl/workbook.xml']).toContain('シーケンス')
  })
})
