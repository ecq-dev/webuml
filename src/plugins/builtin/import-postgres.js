// Reads the table definitions out of a plain-SQL `pg_dump` file. Only CREATE TABLE / VIEW, the ALTER TABLE
// constraints that pg_dump emits separately, and COMMENT ON are looked at; everything else is skipped.
const tableKey = (schema, name) => `${schema}.${name}`;
// ---------- type mapping ----------
const SIMPLE = {
    integer: 'INT',
    int: 'INT',
    int4: 'INT',
    bigint: 'BIGINT',
    int8: 'BIGINT',
    smallint: 'SMALLINT',
    int2: 'SMALLINT',
    serial: 'INT',
    serial4: 'INT',
    bigserial: 'BIGINT',
    serial8: 'BIGINT',
    smallserial: 'SMALLINT',
    text: 'TEXT',
    boolean: 'BOOLEAN',
    bool: 'BOOLEAN',
    'double precision': 'DOUBLE',
    float8: 'DOUBLE',
    real: 'FLOAT',
    float4: 'FLOAT',
    float: 'FLOAT',
    date: 'DATE',
    uuid: 'UUID',
    json: 'JSON',
    jsonb: 'JSONB',
    bytea: 'BYTEA',
    interval: 'INTERVAL',
    timestamptz: 'TIMESTAMPTZ',
    timetz: 'TIMETZ',
    money: 'MONEY',
};
// "character varying(255)" -> { type: 'VARCHAR', length: '255' }. Types with no counterpart keep their PostgreSQL name.
function mapPgType(raw) {
    let s = raw.trim().replace(/\s+/g, ' ');
    let array = '';
    const am = /((?:\s*\[\d*\])+)$/.exec(s);
    if (am) {
        array = '[]'.repeat(am[1].match(/\[/g).length);
        s = s.slice(0, am.index).trim();
    }
    const pm = /^(.*?)\s*\(\s*([\d\s,]*)\s*\)(.*)$/.exec(s);
    const args = pm ? pm[2].replace(/\s/g, '') : '';
    const head = (pm ? `${pm[1]}${pm[3]}` : s).replace(/\s+/g, ' ').trim();
    const key = head.toLowerCase().replace(/^pg_catalog\./, '').replace(/^public\./, '');
    let type;
    let length = args;
    if (key === 'character varying' || key === 'varchar')
        type = 'VARCHAR';
    else if (key === 'character' || key === 'char' || key === 'bpchar' || key === '"char"') {
        type = 'CHAR';
        length = args || '1';
    }
    else if (key === 'numeric' || key === 'decimal')
        type = 'NUMERIC';
    else if (/^timestamp( without time zone)?$/.test(key)) {
        type = 'TIMESTAMP';
        length = '';
    }
    else if (key === 'timestamp with time zone') {
        type = 'TIMESTAMPTZ';
        length = '';
    }
    else if (/^time( without time zone)?$/.test(key)) {
        type = 'TIME';
        length = '';
    }
    else if (key === 'time with time zone') {
        type = 'TIMETZ';
        length = '';
    }
    else if (SIMPLE[key]) {
        type = SIMPLE[key];
        length = '';
    }
    else
        type = head.replace(/^(pg_catalog|public)\./i, '').toUpperCase().replace(/"/g, '');
    if (array)
        return { type: `${type}${array}`, length: '' };
    return { type, length };
}
function tokenize(src) {
    const out = [];
    let i = 0;
    const n = src.length;
    while (i < n) {
        const c = src[i];
        if (/\s/.test(c)) {
            i++;
        }
        else if (c === '-' && src[i + 1] === '-') {
            while (i < n && src[i] !== '\n')
                i++;
        }
        else if (c === '/' && src[i + 1] === '*') {
            const e = src.indexOf('*/', i + 2);
            i = e < 0 ? n : e + 2;
        }
        else if (c === '"') {
            let v = '';
            i++;
            while (i < n) {
                if (src[i] === '"') {
                    if (src[i + 1] === '"') {
                        v += '"';
                        i += 2;
                        continue;
                    }
                    i++;
                    break;
                }
                v += src[i++];
            }
            out.push({ t: 'id', v, q: true });
        }
        else if (c === "'" || ((c === 'E' || c === 'e') && src[i + 1] === "'")) {
            const esc = c !== "'";
            if (esc)
                i++;
            let v = '';
            i++;
            while (i < n) {
                if (src[i] === "'") {
                    if (src[i + 1] === "'") {
                        v += "'";
                        i += 2;
                        continue;
                    }
                    i++;
                    break;
                }
                if (esc && src[i] === '\\' && i + 1 < n) {
                    const nx = src[i + 1];
                    v += nx === 'n' ? '\n' : nx === 't' ? '\t' : nx;
                    i += 2;
                    continue;
                }
                v += src[i++];
            }
            out.push({ t: 'str', v });
        }
        else if (c === '$') {
            const m = /^\$([A-Za-z_]\w*)?\$/.exec(src.slice(i, i + 64));
            if (m) {
                const e = src.indexOf(m[0], i + m[0].length);
                out.push({ t: 'str', v: src.slice(i + m[0].length, e < 0 ? n : e) });
                i = e < 0 ? n : e + m[0].length;
            }
            else {
                out.push({ t: 'p', v: c });
                i++;
            }
        }
        else if (/[A-Za-z_\u0080-￿]/.test(c)) {
            let j = i + 1;
            while (j < n && /[\w$\u0080-￿]/.test(src[j]))
                j++;
            out.push({ t: 'id', v: src.slice(i, j) });
            i = j;
        }
        else if (/\d/.test(c)) {
            let j = i + 1;
            while (j < n && /[\d.]/.test(src[j]))
                j++;
            out.push({ t: 'num', v: src.slice(i, j) });
            i = j;
        }
        else {
            out.push({ t: 'p', v: c });
            i++;
        }
    }
    return out;
}
const up = (t) => (t && t.t === 'id' && !t.q ? t.v.toUpperCase() : '');
const isP = (t, v) => !!t && t.t === 'p' && t.v === v;
// Reads `a`, `a.b` or `a.b.c` starting at toks[i]; returns the parts and the next index.
function qname(toks, i) {
    const parts = [];
    while (toks[i] && toks[i].t === 'id') {
        parts.push(toks[i].v);
        i++;
        if (isP(toks[i], '.'))
            i++;
        else
            break;
    }
    return { parts, next: i };
}
// Names inside "( a, b, c )" starting at the "(" at toks[i]; returns them and the index after ")".
function nameList(toks, i) {
    const names = [];
    if (!isP(toks[i], '('))
        return { names, next: i };
    i++;
    let depth = 1;
    while (i < toks.length && depth > 0) {
        const t = toks[i];
        if (isP(t, '('))
            depth++;
        else if (isP(t, ')'))
            depth--;
        else if (depth === 1 && t.t === 'id')
            names.push(t.v);
        i++;
    }
    return { names, next: i };
}
const refOf = (parts, column) => ({ schema: parts.length > 1 ? parts[parts.length - 2] : 'public', table: parts[parts.length - 1], column });
// ---------- statements ----------
const COLUMN_STOP = new Set(['NOT', 'NULL', 'DEFAULT', 'PRIMARY', 'REFERENCES', 'CONSTRAINT', 'CHECK', 'UNIQUE', 'GENERATED', 'COLLATE']);
const TABLE_CONSTRAINT = new Set(['CONSTRAINT', 'PRIMARY', 'UNIQUE', 'FOREIGN', 'CHECK', 'LIKE', 'EXCLUDE']);
function splitTop(toks, from) {
    // toks[from] is "(" ; split its content on top-level commas.
    const items = [];
    let cur = [];
    let depth = 0;
    let i = from;
    for (; i < toks.length; i++) {
        const t = toks[i];
        if (isP(t, '(')) {
            depth++;
            if (depth === 1)
                continue;
        }
        else if (isP(t, ')')) {
            depth--;
            if (depth === 0) {
                i++;
                break;
            }
        }
        else if (isP(t, ',') && depth === 1) {
            items.push(cur);
            cur = [];
            continue;
        }
        cur.push(t);
    }
    if (cur.length)
        items.push(cur);
    return { items, next: i };
}
// ON DELETE / ON UPDATE actions found in toks from `from` on.
function fkActions(toks, from) {
    const out = { onDelete: '', onUpdate: '' };
    for (let i = from; i < toks.length; i++) {
        if (up(toks[i]) !== 'ON')
            continue;
        const which = up(toks[i + 1]);
        if (which !== 'DELETE' && which !== 'UPDATE')
            continue;
        const a = up(toks[i + 2]);
        const action = a === 'SET' ? `SET ${up(toks[i + 3])}` : a === 'NO' ? 'NO ACTION' : a;
        if (['CASCADE', 'RESTRICT', 'NO ACTION', 'SET NULL', 'SET DEFAULT'].includes(action))
            out[which === 'DELETE' ? 'onDelete' : 'onUpdate'] = action;
    }
    return out;
}
function addForeignKey(table, name, cols, parts, parentCols, actions) {
    const ref = refOf(parts, '');
    if (!cols.length)
        return;
    (table.foreignKeys || (table.foreignKeys = [])).push({
        name,
        columns: cols,
        ref: { schema: ref.schema, table: ref.table, columns: cols.map((_, k) => parentCols[k] ?? parentCols[0] ?? 'id') },
        onDelete: actions.onDelete,
        onUpdate: actions.onUpdate,
    });
}
// UNIQUE over one column marks the column; over several it is a unique index.
function addUnique(table, name, cols) {
    if (!cols.length)
        return;
    if (cols.length === 1) {
        const c = table.columns.find((x) => x.name === cols[0]);
        if (c) {
            c.unique = true;
            return;
        }
    }
    addIndex(table, name, true, cols);
}
function addIndex(table, name, unique, cols) {
    if (!cols.length)
        return;
    (table.indexes || (table.indexes = [])).push({ name, unique, columns: cols });
}
// CREATE [UNIQUE] INDEX name ON table [USING m] (col, ...): plain column lists only (expressions and partial indexes are skipped).
function onCreateIndex(m, toks) {
    let i = 1;
    const unique = up(toks[i]) === 'UNIQUE';
    while (i < toks.length && up(toks[i]) !== 'INDEX')
        i++;
    i++;
    if (up(toks[i]) === 'CONCURRENTLY')
        i++;
    if (up(toks[i]) === 'IF')
        i += 3;
    let name = '';
    if (up(toks[i]) !== 'ON') {
        name = toks[i] && toks[i].t === 'id' ? toks[i].v : '';
        i++;
    }
    if (up(toks[i]) !== 'ON')
        return;
    i++;
    if (up(toks[i]) === 'ONLY')
        i++;
    const { parts, next } = qname(toks, i);
    const table = m.tables.get(tableKey(parts.length > 1 ? parts[parts.length - 2] : 'public', parts[parts.length - 1]));
    if (!table)
        return;
    i = next;
    if (up(toks[i]) === 'USING')
        i += 2;
    if (!isP(toks[i], '('))
        return;
    const { items, next: after } = splitTop(toks, i);
    if (toks.slice(after).some((t) => up(t) === 'WHERE'))
        return;
    const cols = [];
    for (const item of items) {
        // "col [ASC|DESC] [NULLS ..]": the first token must be a plain column of the table and not a function call.
        if (!item.length || item[0].t !== 'id' || isP(item[1], '(') || !table.columns.some((c) => c.name === item[0].v))
            return;
        cols.push(item[0].v);
    }
    addIndex(table, name, unique, cols);
}
// Applies "PRIMARY KEY (..)" / "FOREIGN KEY (..) REFERENCES t (..)" found in a table constraint or ALTER TABLE.
function applyConstraint(table, toks) {
    let i = 0;
    if (up(toks[i]) === 'CONSTRAINT')
        i += 2;
    const kind = `${up(toks[i])} ${up(toks[i + 1])}`;
    if (kind === 'PRIMARY KEY') {
        const { names } = nameList(toks, i + 2);
        for (const n of names) {
            const c = table.columns.find((x) => x.name === n);
            if (c) {
                c.pk = true;
                c.notNull = true;
            }
        }
    }
    else if (up(toks[i]) === 'UNIQUE') {
        const { names } = nameList(toks, i + 1);
        addUnique(table, up(toks[0]) === 'CONSTRAINT' ? toks[1].v : '', names);
    }
    else if (kind === 'FOREIGN KEY') {
        const { names, next } = nameList(toks, i + 2);
        if (up(toks[next]) !== 'REFERENCES')
            return;
        const target = qname(toks, next + 1);
        const { names: targetCols } = nameList(toks, target.next);
        addForeignKey(table, up(toks[0]) === 'CONSTRAINT' ? toks[1].v : '', names, target.parts, targetCols, fkActions(toks, target.next));
    }
}
// Source text of an expression from its tokens, e.g. nextval('s'::regclass), 'x'::text, now().
function exprText(toks) {
    let out = '';
    let prevWord = false;
    for (const t of toks) {
        const word = t.t !== 'p';
        const text = t.t === 'str' ? `'${t.v.replace(/'/g, "''")}'` : t.t === 'id' && t.q ? `"${t.v}"` : t.v;
        out += (word && prevWord ? ' ' : '') + text;
        prevWord = word;
    }
    return out.trim();
}
function parseColumn(item) {
    if (!item.length || item[0].t !== 'id')
        return null;
    const col = { name: item[0].v, type: '', length: '', notNull: false, pk: false, comment: '' };
    let i = 1;
    const type = [];
    let depth = 0;
    for (; i < item.length; i++) {
        const t = item[i];
        if (depth === 0 && COLUMN_STOP.has(up(t)))
            break;
        if (isP(t, '('))
            depth++;
        if (isP(t, ')'))
            depth--;
        type.push(t.t === 'id' && t.q ? `"${t.v}"` : t.v);
    }
    const raw = type.join(' ').replace(/ ?\( ?/g, '(').replace(/ ?\) ?/g, ') ').replace(/ ?, ?/g, ',').replace(/ ?\. ?/g, '.').replace(/ ?\[ ?/g, '[').replace(/ ?\] ?/g, ']').trim();
    Object.assign(col, mapPgType(raw));
    // Constraint keywords that follow the type.
    while (i < item.length) {
        const w = up(item[i]);
        if (w === 'NOT' && up(item[i + 1]) === 'NULL') {
            col.notNull = true;
            i += 2;
        }
        else if (w === 'PRIMARY' && up(item[i + 1]) === 'KEY') {
            col.pk = true;
            col.notNull = true;
            i += 2;
        }
        else if (w === 'REFERENCES') {
            const target = qname(item, i + 1);
            const { names, next } = nameList(item, target.next);
            col.inlineRef = { parts: target.parts, cols: names, actions: fkActions(item, next) };
            i = next;
        }
        else if (w === 'DEFAULT') {
            // Take the expression up to the next constraint keyword (at depth 0).
            const start = ++i;
            let d = 0;
            while (i < item.length) {
                const t = item[i];
                if (isP(t, '('))
                    d++;
                else if (isP(t, ')'))
                    d--;
                else if (d === 0 && COLUMN_STOP.has(up(t)) && (up(t) !== 'NOT' || up(item[i + 1]) === 'NULL'))
                    break;
                i++;
            }
            const text = exprText(item.slice(start, i));
            // nextval() stays as the default; result() turns it into auto-numbering when the sequence is the column's own (serial).
            if (text)
                col.default = text;
        }
        else if (w === 'UNIQUE') {
            col.unique = true;
            i++;
        }
        else if (w === 'CHECK') {
            i++;
            if (isP(item[i], '(')) {
                const start = i + 1;
                let d = 0;
                for (; i < item.length; i++) {
                    if (isP(item[i], '('))
                        d++;
                    else if (isP(item[i], ')') && --d === 0)
                        break;
                }
                const text = exprText(item.slice(start, i));
                if (text && !col.check)
                    col.check = text;
                i++;
            }
        }
        else if (w === 'GENERATED') {
            // GENERATED { ALWAYS | BY DEFAULT } AS IDENTITY [(...)] is auto-numbering; a generated expression is skipped.
            i++;
            let d = 0;
            while (i < item.length) {
                const t = item[i];
                if (d === 0 && up(t) === 'IDENTITY')
                    col.identity = true;
                if (isP(t, '('))
                    d++;
                else if (isP(t, ')'))
                    d--;
                else if (d === 0 && (up(t) === 'NOT' || up(t) === 'PRIMARY' || up(t) === 'REFERENCES' || up(t) === 'UNIQUE' || up(t) === 'CHECK' || (up(t) === 'DEFAULT' && up(item[i - 1]) !== 'BY')) && (up(t) !== 'NOT' || up(item[i + 1]) === 'NULL'))
                    break;
                i++;
            }
        }
        else if (w === 'COLLATE' || w === 'CONSTRAINT' || w === 'NULL') {
            i++;
            if (w === 'CONSTRAINT')
                i++; // the constraint's name
        }
        else
            i++;
    }
    return col;
}
function onCreateTable(m, toks) {
    let i = 1; // after CREATE
    while (i < toks.length && up(toks[i]) !== 'TABLE')
        i++;
    i++;
    if (up(toks[i]) === 'IF')
        i += 3;
    const { parts, next } = qname(toks, i);
    if (!parts.length)
        return;
    const schema = parts.length > 1 ? parts[parts.length - 2] : 'public';
    const name = parts[parts.length - 1];
    const table = { schema, name, kind: 'table', comment: '', columns: [] };
    i = next;
    if (up(toks[i]) === 'PARTITION' && up(toks[i + 1]) === 'OF') {
        const parent = qname(toks, i + 2).parts;
        table.partitionOf = tableKey(parent.length > 1 ? parent[parent.length - 2] : 'public', parent[parent.length - 1]);
        m.tables.set(tableKey(schema, name), table);
        return;
    }
    if (isP(toks[i], '(')) {
        const { items } = splitTop(toks, i);
        for (const item of items) {
            if (TABLE_CONSTRAINT.has(up(item[0])))
                applyConstraint(table, item);
            else {
                const c = parseColumn(item);
                if (c) {
                    table.columns.push(c);
                    if (c.inlineRef) {
                        addForeignKey(table, '', [c.name], c.inlineRef.parts, c.inlineRef.cols, c.inlineRef.actions);
                        delete c.inlineRef;
                    }
                }
            }
        }
    }
    m.tables.set(tableKey(schema, name), table);
}
function onCreateView(m, toks) {
    let i = 1;
    while (i < toks.length && up(toks[i]) !== 'VIEW')
        i++;
    i++;
    const { parts, next } = qname(toks, i);
    if (!parts.length)
        return;
    const schema = parts.length > 1 ? parts[parts.length - 2] : 'public';
    const name = parts[parts.length - 1];
    const columns = isP(toks[next], '(')
        ? nameList(toks, next).names.map((n) => ({ name: n, type: '', length: '', notNull: false, pk: false, comment: '' }))
        : [];
    m.tables.set(tableKey(schema, name), { schema, name, kind: 'view', comment: '', columns });
}
function onAlterTable(m, toks) {
    let i = 2;
    if (up(toks[i]) === 'ONLY')
        i++;
    if (up(toks[i]) === 'IF')
        i += 2;
    const { parts, next } = qname(toks, i);
    const schema = parts.length > 1 ? parts[parts.length - 2] : 'public';
    const table = m.tables.get(tableKey(schema, parts[parts.length - 1]));
    if (!table)
        return;
    i = next;
    if (up(toks[i]) === 'ADD' && up(toks[i + 1]) === 'CONSTRAINT')
        applyConstraint(table, toks.slice(i + 1));
    else if (up(toks[i]) === 'ALTER' && up(toks[i + 1]) === 'COLUMN') {
        // pg_dump writes serial defaults and identity columns as separate ALTER TABLE statements.
        const col = table.columns.find((c) => c.name === (toks[i + 2] && toks[i + 2].v));
        const verb = `${up(toks[i + 3])} ${up(toks[i + 4])}`;
        if (col && verb === 'ADD GENERATED')
            col.identity = true;
        else if (col && verb === 'SET DEFAULT') {
            const text = exprText(toks.slice(i + 5));
            if (text)
                col.default = text;
        }
    }
    else if (up(toks[i]) === 'ATTACH' && up(toks[i + 1]) === 'PARTITION') {
        const child = qname(toks, i + 2).parts;
        const c = m.tables.get(tableKey(child.length > 1 ? child[child.length - 2] : 'public', child[child.length - 1]));
        if (c)
            c.partitionOf = tableKey(table.schema, table.name);
    }
}
function onComment(m, toks) {
    let i = 2;
    let what = up(toks[i]);
    if (what === 'MATERIALIZED') {
        i++;
        what = 'VIEW';
    }
    i++;
    const { parts, next } = qname(toks, i);
    if (up(toks[next]) !== 'IS')
        return;
    const text = toks[next + 1]?.t === 'str' ? toks[next + 1].v : '';
    if (what === 'TABLE' || what === 'VIEW') {
        const t = m.tables.get(tableKey(parts.length > 1 ? parts[parts.length - 2] : 'public', parts[parts.length - 1]));
        if (t)
            t.comment = text;
    }
    else if (what === 'SEQUENCE') {
        const q = m.sequences.get(tableKey(parts.length > 1 ? parts[parts.length - 2] : 'public', parts[parts.length - 1]));
        if (q)
            q.comment = text;
    }
    else if (what === 'COLUMN' && parts.length >= 2) {
        const col = parts[parts.length - 1];
        const tn = parts[parts.length - 2];
        const sc = parts.length >= 3 ? parts[parts.length - 3] : 'public';
        const c = m.tables.get(tableKey(sc, tn))?.columns.find((x) => x.name === col);
        if (c)
            c.comment = text;
    }
}
function seqNum(toks, i) {
    let neg = false;
    if (isP(toks[i], '-') || isP(toks[i], '+')) {
        neg = toks[i].v === '-';
        i++;
    }
    return toks[i] && toks[i].t === 'num' ? (neg ? '-' : '') + toks[i].v : '';
}
function onCreateSequence(m, toks) {
    let i = 1;
    while (i < toks.length && up(toks[i]) !== 'SEQUENCE')
        i++;
    i++;
    if (up(toks[i]) === 'IF' && up(toks[i + 1]) === 'NOT') i += 3;
    const { parts, next } = qname(toks, i);
    if (!parts.length)
        return;
    const seq = { schema: parts.length > 1 ? parts[parts.length - 2] : 'public', name: parts[parts.length - 1], type: '', start: '', increment: '', min: '', max: '', cache: '', cycle: false, comment: '' };
    i = next;
    while (i < toks.length) {
        const w = up(toks[i]);
        const w2 = up(toks[i + 1]);
        if (w === 'AS') {
            seq.type = (toks[i + 1] && toks[i + 1].v || '').toLowerCase();
            i += 2;
        }
        else if (w === 'INCREMENT') {
            i += w2 === 'BY' ? 2 : 1;
            seq.increment = seqNum(toks, i);
        }
        else if (w === 'START') {
            i += w2 === 'WITH' ? 2 : 1;
            seq.start = seqNum(toks, i);
        }
        else if (w === 'MINVALUE')
            seq.min = seqNum(toks, ++i);
        else if (w === 'MAXVALUE')
            seq.max = seqNum(toks, ++i);
        else if (w === 'CACHE')
            seq.cache = seqNum(toks, ++i);
        else if (w === 'NO' && w2 === 'CYCLE')
            seq.cycle = false;
        else if (w === 'CYCLE')
            seq.cycle = true;
        else if (w === 'OWNED' && w2 === 'BY')
            ownedBy(seq, toks, i + 2);
        i++;
    }
    m.sequences.set(tableKey(seq.schema, seq.name), seq);
}
function ownedBy(seq, toks, i) {
    if (up(toks[i]) === 'NONE') {
        delete seq.ownedBy;
        return;
    }
    const { parts } = qname(toks, i);
    if (parts.length >= 2)
        seq.ownedBy = { schema: parts.length >= 3 ? parts[parts.length - 3] : 'public', table: parts[parts.length - 2], column: parts[parts.length - 1] };
}
function onAlterSequence(m, toks) {
    let i = 2;
    if (up(toks[i]) === 'IF') i += 2;
    const { parts, next } = qname(toks, i);
    const seq = m.sequences.get(tableKey(parts.length > 1 ? parts[parts.length - 2] : 'public', parts[parts.length - 1]));
    if (seq && up(toks[next]) === 'OWNED' && up(toks[next + 1]) === 'BY')
        ownedBy(seq, toks, next + 2);
}
// A sequence owned by a column that defaults to nextval() of it is how pg_dump writes serial: that column is auto-numbered
// and the sequence is not a separate object. Any other sequence stays one.
function resolveSequences(m) {
    const owned = new Set();
    for (const t of m.tables.values())
        for (const c of t.columns) {
            const mm = /^nextval\(\s*'((?:[^']|'')*)'/i.exec(c.default || '');
            if (!mm)
                continue;
            const parts = mm[1].replace(/''/g, "'").split('.').map((x) => x.replace(/^"|"$/g, ''));
            const key = tableKey(parts.length > 1 ? parts[parts.length - 2] : 'public', parts[parts.length - 1]);
            const seq = m.sequences.get(key);
            if (seq && seq.ownedBy && seq.ownedBy.schema === t.schema && seq.ownedBy.table === t.name && seq.ownedBy.column === c.name) {
                c.identity = true;
                c.default = '';
                owned.add(key);
            }
        }
    return [...m.sequences].filter(([k]) => !owned.has(k)).map(([, v]) => v);
}
function handle(m, stmt) {
    const toks = tokenize(stmt);
    const a = up(toks[0]);
    const b = up(toks[1]);
    if (a === 'CREATE' && b === 'SCHEMA') {
        const i = up(toks[2]) === 'IF' ? 5 : 2;
        if (toks[i]?.t === 'id')
            m.schemas.add(toks[i].v);
    }
    else if (a === 'CREATE' && (b === 'INDEX' || (b === 'UNIQUE' && up(toks[2]) === 'INDEX')))
        onCreateIndex(m, toks);
    else if (a === 'CREATE' && b === 'SEQUENCE')
        onCreateSequence(m, toks);
    else if (a === 'CREATE') {
        let i = 1;
        while (i < toks.length && i < 8 && up(toks[i]) !== 'TABLE' && up(toks[i]) !== 'VIEW')
            i++;
        if (up(toks[i]) === 'TABLE')
            onCreateTable(m, toks);
        else if (up(toks[i]) === 'VIEW')
            onCreateView(m, toks);
    }
    else if (a === 'ALTER' && b === 'SEQUENCE')
        onAlterSequence(m, toks);
    else if (a === 'ALTER' && b === 'TABLE')
        onAlterTable(m, toks);
    else if (a === 'COMMENT' && b === 'ON')
        onComment(m, toks);
}
// ---------- statement splitter (line by line) ----------
const KEEP = /^\s*(CREATE\s+(OR\s+REPLACE\s+)?((GLOBAL\s+|LOCAL\s+)?(TEMP\w*\s+|UNLOGGED\s+))?(MATERIALIZED\s+|RECURSIVE\s+)?(TABLE|VIEW)\b|CREATE\s+SCHEMA\b|CREATE\s+(UNIQUE\s+)?INDEX\b|CREATE\s+SEQUENCE\b|ALTER\s+SEQUENCE\b|ALTER\s+TABLE\b|COMMENT\s+ON\s+(TABLE|SEQUENCE|COLUMN|VIEW|MATERIALIZED\s+VIEW)\b)/i;
class DumpParser {
    model = { tables: new Map(), schemas: new Set(), sequences: new Map() };
    buf = '';
    decided = false;
    keep = false;
    inCopy = false;
    inSingle = false;
    inDouble = false;
    inBlock = false;
    dollar = '';
    started = false;
    feed(rawLine) {
        const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
        if (this.inCopy) {
            if (line === '\\.')
                this.inCopy = false;
            return;
        }
        const idle = !this.started && !this.inSingle && !this.inDouble && !this.inBlock && !this.dollar;
        if (idle) {
            if (line === '' || line.startsWith('--') || line.startsWith('\\'))
                return;
            if (/^COPY\s.*\sFROM\s+stdin;?\s*$/i.test(line)) {
                this.inCopy = true;
                return;
            }
        }
        this.scan(line + '\n');
    }
    scan(s) {
        let start = 0;
        const n = s.length;
        for (let i = 0; i < n; i++) {
            const c = s[i];
            if (this.inBlock) {
                if (c === '*' && s[i + 1] === '/') {
                    this.inBlock = false;
                    i++;
                }
            }
            else if (this.dollar) {
                if (c === '$' && s.startsWith(this.dollar, i)) {
                    i += this.dollar.length - 1;
                    this.dollar = '';
                }
            }
            else if (this.inSingle) {
                if (c === "'") {
                    if (s[i + 1] === "'")
                        i++;
                    else
                        this.inSingle = false;
                }
                else if (c === '\\' && this.escapeStrings)
                    i++;
            }
            else if (this.inDouble) {
                if (c === '"') {
                    if (s[i + 1] === '"')
                        i++;
                    else
                        this.inDouble = false;
                }
            }
            else if (c === '-' && s[i + 1] === '-') {
                // Line comment: copy what came before it and drop the rest of the line.
                this.take(s.slice(start, i));
                start = n;
                break;
            }
            else if (c === '/' && s[i + 1] === '*') {
                this.inBlock = true;
                i++;
            }
            else if (c === "'") {
                this.inSingle = true;
                this.escapeStrings = i > 0 && (s[i - 1] === 'E' || s[i - 1] === 'e');
            }
            else if (c === '"')
                this.inDouble = true;
            else if (c === '$') {
                const m = /^\$([A-Za-z_]\w*)?\$/.exec(s.slice(i, i + 64));
                if (m) {
                    this.dollar = m[0];
                    i += m[0].length - 1;
                }
            }
            else if (c === ';') {
                this.take(s.slice(start, i));
                this.finish();
                start = i + 1;
            }
        }
        if (start < n)
            this.take(s.slice(start));
    }
    escapeStrings = false;
    take(text) {
        if (!this.started) {
            if (!text.trim())
                return;
            this.started = true;
        }
        if (this.decided && !this.keep)
            return;
        this.buf += text;
        if (!this.decided && this.buf.length >= 90)
            this.decide();
    }
    decide() {
        this.decided = true;
        this.keep = KEEP.test(this.buf);
        if (!this.keep)
            this.buf = '';
    }
    finish() {
        if (!this.decided)
            this.decide();
        if (this.keep && this.buf.trim()) {
            try {
                handle(this.model, this.buf);
            }
            catch {
                /* a statement we cannot read is skipped */
            }
        }
        this.buf = '';
        this.decided = false;
        this.keep = false;
        this.started = false;
    }
    result() {
        if (this.started)
            this.finish();
        const tables = [...this.model.tables.values()];
        const sequences = resolveSequences(this.model);
        return { tables, sequences, schemas: [...new Set([...this.model.schemas, ...tables.map((t) => t.schema), ...sequences.map((q) => q.schema)])] };
    }
}
function parseDumpText(text) {
    const p = new DumpParser();
    for (const line of text.split('\n'))
        p.feed(line);
    return p.result();
}
// Streams a file so a dump with table data (COPY blocks) never has to fit in memory.
async function parseDumpFile(file, onProgress) {
    const p = new DumpParser();
    const reader = file.stream().pipeThrough(new TextDecoderStream()).getReader();
    let rest = '';
    let read = 0;
    let last = performance.now();
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        read += value.length;
        const parts = (rest + value).split('\n');
        rest = parts.pop() ?? '';
        for (const l of parts)
            p.feed(l);
        if (performance.now() - last > 60) {
            onProgress?.(Math.min(1, read / Math.max(1, file.size)));
            await new Promise((r) => setTimeout(r));
            last = performance.now();
        }
    }
    if (rest)
        p.feed(rest);
    onProgress?.(1);
    return p.result();
}

// ---------- plugin entry ----------
// The host hands over the picked file; progress() reports 0..1 while it is read.
async function run(input) {
  const d = await parseDumpFile(input.file, progress)
  if (!d.tables.length) throw new Error('テーブル定義が見つかりませんでした。pg_dump のプレーンSQL(-Fp)か確認してください')
  return { type: 'import', title: input.file.name, schemas: d.schemas, tables: d.tables, sequences: d.sequences }
}
