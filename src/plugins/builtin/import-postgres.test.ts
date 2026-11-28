import { describe, expect, it } from 'vitest'
import sample from './__fixtures__/sample.sql?raw'
import code from './import-postgres.js?raw'
// The parser is plugin code (a plain script); load its functions the way the sandbox would.
const { mapPgType, parseDumpText } = new Function(`${code}\nreturn { mapPgType, parseDumpText }`)() as { mapPgType: (s: string) => { type: string; length: string }; parseDumpText: (t: string) => { tables: any[]; schemas: string[]; sequences: any[] } }

const byName = (t: { tables: any[] }) => Object.fromEntries(t.tables.map((x) => [`${x.schema}.${x.name}`, x]))

describe('mapPgType', () => {
  it('maps common types', () => {
    expect(mapPgType('character varying(255)')).toEqual({ type: 'VARCHAR', length: '255' })
    expect(mapPgType('integer')).toEqual({ type: 'INT', length: '' })
    expect(mapPgType('numeric(10,2)')).toEqual({ type: 'NUMERIC', length: '10,2' })
    expect(mapPgType('timestamp(3) with time zone')).toEqual({ type: 'TIMESTAMPTZ', length: '' })
    expect(mapPgType('timestamp without time zone')).toEqual({ type: 'TIMESTAMP', length: '' })
    expect(mapPgType('character(8)')).toEqual({ type: 'CHAR', length: '8' })
    expect(mapPgType('double precision')).toEqual({ type: 'DOUBLE', length: '' })
    expect(mapPgType('text[]')).toEqual({ type: 'TEXT[]', length: '' })
    expect(mapPgType('public.order_status')).toEqual({ type: 'ORDER_STATUS', length: '' })
  })
})

describe('parseDumpText', () => {
  const t = byName(parseDumpText(sample))

  it('finds tables and views, ignoring data, functions and indexes', () => {
    expect(Object.keys(t).sort()).toEqual(['public.logs_2024', 'public.order_items', 'public.user_summary', 'public.users', 'sales.orders'])
    expect(t['public.user_summary'].kind).toBe('view')
    expect(t['public.users'].kind).toBe('table')
  })

  it('reads columns with types, lengths and not-null', () => {
    const u = t['public.users'].columns
    expect(u.map((c: any) => c.name)).toEqual(['id', 'name', 'email', 'created_at', 'tags', 'Order'])
    expect(u[1]).toMatchObject({ type: 'VARCHAR', length: '255', notNull: true })
    expect(u[2].notNull).toBe(false)
    expect(u[3]).toMatchObject({ type: 'TIMESTAMP', notNull: true })
    expect(u[4].type).toBe('TEXT[]')
    const o = t['sales.orders'].columns
    expect(o[3]).toMatchObject({ type: 'NUMERIC', length: '10,2' })
    expect(o[4].type).toBe('TIMESTAMPTZ')
    expect(o[2].type).toBe('ORDER_STATUS')
    expect(o).toHaveLength(6)
  })

  it('applies primary keys, including composite ones', () => {
    expect(t['public.users'].columns[0]).toMatchObject({ pk: true, notNull: true })
    const items = t['public.order_items'].columns
    expect(items.filter((c: any) => c.pk).map((c: any) => c.name)).toEqual(['order_id', 'line_no'])
  })

  it('applies foreign keys from ALTER TABLE', () => {
    expect(t['sales.orders'].foreignKeys).toEqual([{ name: 'orders_user_fk', columns: ['user_id'], ref: { schema: 'public', table: 'users', columns: ['id'] }, onDelete: 'CASCADE', onUpdate: '' }])
    expect(t['public.order_items'].foreignKeys).toEqual([{ name: 'items_order_fk', columns: ['order_id'], ref: { schema: 'sales', table: 'orders', columns: ['id'] }, onDelete: '', onUpdate: '' }])
  })

  it('reads comments, including escaped quotes', () => {
    expect(t['public.users'].comment).toBe('ユーザー')
    expect(t['public.users'].columns[1].comment).toBe('氏名')
    expect(t['sales.orders'].columns[3].comment).toBe("it's total")
    expect(t['public.user_summary'].comment).toBe('サマリ')
  })

  it('marks partitions and does not treat data lines as statements', () => {
    expect(t['public.logs_2024'].partitionOf).toBe('public.logs')
    expect(t['public.fake']).toBeUndefined()
  })

  it('handles CRLF line endings', () => {
    const crlf = byName(parseDumpText(sample.replace(/\n/g, '\r\n')))
    expect(Object.keys(crlf).sort()).toEqual(Object.keys(t).sort())
    expect(crlf['public.users'].columns).toEqual(t['public.users'].columns)
  })
})

describe('column defaults', () => {
  const sql = `CREATE TABLE public.t (
    id integer DEFAULT nextval('public.t_id_seq'::regclass) NOT NULL,
    n integer DEFAULT 0 NOT NULL,
    s character varying(10) DEFAULT 'a''b'::character varying,
    at timestamp without time zone DEFAULT now() NOT NULL,
    f boolean DEFAULT false
  );`
  const cols = Object.fromEntries(parseDumpText(sql).tables[0].columns.map((c: any) => [c.name, c]))
  it('keeps default expressions as DDL text', () => {
    expect(cols.n.default).toBe('0')
    expect(cols.s.default).toBe("'a''b'::character varying")
    expect(cols.at.default).toBe('now()')
    expect(cols.f.default).toBe('false')
  })
  it('keeps nextval() as the default when no owned sequence is known', () => {
    expect(cols.id.default).toBe("nextval('public.t_id_seq'::regclass)")
    expect(cols.id.notNull).toBe(true)
  })
})

describe('sequences', () => {
  const sql = `CREATE TABLE public.t (
    id integer NOT NULL,
    no integer NOT NULL
  );
  CREATE SEQUENCE public.t_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
  ALTER SEQUENCE public.t_id_seq OWNED BY public.t.id;
  ALTER TABLE ONLY public.t ALTER COLUMN id SET DEFAULT nextval('public.t_id_seq'::regclass);
  CREATE SEQUENCE public.order_no_seq START WITH 1000 INCREMENT BY 10 MINVALUE 1000 MAXVALUE 99999 CACHE 5 CYCLE;
  COMMENT ON SEQUENCE public.order_no_seq IS 'order numbers';
  ALTER TABLE ONLY public.t ALTER COLUMN no SET DEFAULT nextval('public.order_no_seq'::regclass);`
  const d = parseDumpText(sql) as any
  const col = (n: string) => d.tables[0].columns.find((c: any) => c.name === n)
  it('turns a sequence owned by its column into an auto-numbered column', () => {
    expect(col('id')).toMatchObject({ identity: true, default: '' })
    expect(d.sequences.map((q: any) => q.name)).toEqual(['order_no_seq'])
  })
  it('reads the options of a free sequence and keeps the column default', () => {
    expect(d.sequences[0]).toMatchObject({ schema: 'public', name: 'order_no_seq', start: '1000', increment: '10', min: '1000', max: '99999', cache: '5', cycle: true, comment: 'order numbers' })
    expect(col('no').default).toBe("nextval('public.order_no_seq'::regclass)")
    expect(col('no').identity).toBeFalsy()
  })
})

describe('constraints and indexes', () => {
  const sql = `CREATE TABLE public.t (
    id bigint GENERATED BY DEFAULT AS IDENTITY NOT NULL,
    code character varying(8) NOT NULL UNIQUE,
    age integer CONSTRAINT age_ok CHECK ((age >= 0)),
    a integer,
    b integer,
    seq integer NOT NULL
  );
  ALTER TABLE ONLY public.t ADD CONSTRAINT t_pkey PRIMARY KEY (id);
  ALTER TABLE ONLY public.t ADD CONSTRAINT t_a_b_key UNIQUE (a, b);
  ALTER TABLE ONLY public.t ADD CONSTRAINT t_seq_key UNIQUE (seq);
  ALTER TABLE ONLY public.t ALTER COLUMN seq SET DEFAULT nextval('public.t_seq_seq'::regclass);
  CREATE INDEX t_age_idx ON public.t USING btree (age DESC);
  CREATE UNIQUE INDEX t_b_a_idx ON public.t USING btree (b, a);
  CREATE INDEX t_expr_idx ON public.t USING btree (lower((code)::text));
  CREATE INDEX t_part_idx ON public.t USING btree (a) WHERE (a > 0);`
  const t = parseDumpText(sql).tables[0]
  const col = (n: string) => t.columns.find((c: any) => c.name === n)
  it('reads identity, unique, check and nextval defaults', () => {
    expect(col('id').identity).toBe(true)
    expect(col('code').unique).toBe(true)
    expect(col('age').check).toBe('(age>=0)')
    expect(col('seq')).toMatchObject({ unique: true, default: "nextval('public.t_seq_seq'::regclass)" })
  })
  it('turns multi-column UNIQUE and plain-column indexes into indexes; skips expressions and partial ones', () => {
    expect(t.indexes).toEqual([
      { name: 't_a_b_key', unique: true, columns: ['a', 'b'] },
      { name: 't_age_idx', unique: false, columns: ['age'] },
      { name: 't_b_a_idx', unique: true, columns: ['b', 'a'] },
    ])
  })
})
