// DB差分反映SQLの生成。改修前の .webuml(input.before)と今のプロジェクトを比べて、DBを最新にするSQLを作る。
// 方式(options.format): sql / flyway / liquibase、DB種別(options.db): postgresql / oracle / mysql / sqlite
// プラグインのサンドボックスの中で動く、素のJavaScript。

// ---------- 文字列まわり ----------
function norm(s) {
  return String(s || '').toLowerCase()
}
function lit(s) {
  return "'" + String(s).replace(/'/g, "''") + "'"
}
var ORACLE_RESERVED = 'ACCESS ADD ALL ALTER AND ANY AS ASC AUDIT BETWEEN BY CHAR CHECK CLUSTER COLUMN COMMENT COMPRESS CONNECT CREATE CURRENT DATE DECIMAL DEFAULT DELETE DESC DISTINCT DROP ELSE EXCLUSIVE EXISTS FILE FLOAT FOR FROM GRANT GROUP HAVING IDENTIFIED IMMEDIATE IN INCREMENT INDEX INITIAL INSERT INTEGER INTERSECT INTO IS LEVEL LIKE LOCK LONG MAXEXTENTS MINUS MODE MODIFY NOAUDIT NOCOMPRESS NOT NOWAIT NULL NUMBER OF OFFLINE ON ONLINE OPTION OR ORDER PCTFREE PRIOR PUBLIC RAW RENAME RESOURCE REVOKE ROW ROWID ROWNUM ROWS SELECT SESSION SET SHARE SIZE SMALLINT START SUCCESSFUL SYNONYM SYSDATE TABLE THEN TO TRIGGER UID UNION UNIQUE UPDATE USER VALIDATE VALUES VARCHAR VARCHAR2 VIEW WHENEVER WHERE WITH'.split(' ')

// ---------- DBごとの違い ----------
var DIALECTS = {
  postgresql: {
    label: 'PostgreSQL',
    q: function (n) {
      return /^[a-z_][a-z0-9_]*$/.test(n) ? n : '"' + String(n).replace(/"/g, '""') + '"'
    },
    sequences: true,
    commentOn: true
  },
  oracle: {
    label: 'Oracle',
    q: function (n) {
      var ok = /^[A-Za-z][A-Za-z0-9_$#]*$/.test(n) && n.length <= 30 && ORACLE_RESERVED.indexOf(n.toUpperCase()) < 0
      return ok ? n : '"' + String(n).replace(/"/g, '""') + '"'
    },
    sequences: true,
    commentOn: true
  },
  mysql: {
    label: 'MySQL',
    q: function (n) {
      return '`' + String(n).replace(/`/g, '``') + '`'
    },
    sequences: false,
    commentOn: false
  },
  sqlite: {
    label: 'SQLite',
    q: function (n) {
      return /^[A-Za-z_][A-Za-z0-9_]*$/.test(n) ? n : '"' + String(n).replace(/"/g, '""') + '"'
    },
    sequences: false,
    commentOn: false,
    inlineFk: true
  }
}

var INTS = { INT: 1, INTEGER: 1, SMALLINT: 1, BIGINT: 1, TINYINT: 1, MEDIUMINT: 1, INT2: 1, INT4: 1, INT8: 1, SERIAL: 1, BIGSERIAL: 1 }

// カラムの型を、DBごとの書き方にする(WebUMLの型名はPostgreSQL風)
function typeOf(D, c) {
  var t = String(c.type || 'TEXT').toUpperCase().replace(/\s+/g, ' ')
  var len = c.length || ''
  var withLen = function (name, def) {
    var l = len || def || ''
    return l ? name + '(' + l + ')' : name
  }
  if (D.key === 'postgresql') return len ? t + '(' + len + ')' : t
  if (t === 'CHARACTER VARYING') t = 'VARCHAR'
  if (t === 'CHARACTER') t = 'CHAR'
  if (D.key === 'mysql') {
    if (t === 'VARCHAR') return withLen('VARCHAR', '255')
    if (t === 'TIMESTAMP' || t === 'TIMESTAMPTZ' || t === 'TIMESTAMP WITHOUT TIME ZONE' || t === 'TIMESTAMP WITH TIME ZONE') return 'DATETIME'
    if (t === 'NUMERIC' || t === 'DECIMAL') return len ? 'DECIMAL(' + len + ')' : 'DECIMAL'
    if (t === 'UUID') return 'CHAR(36)'
    if (t === 'JSONB') return 'JSON'
    if (t === 'BYTEA') return 'BLOB'
    if (t === 'DOUBLE PRECISION') return 'DOUBLE'
    if (t === 'SERIAL') return 'INT'
    if (t === 'BIGSERIAL') return 'BIGINT'
    return len ? t + '(' + len + ')' : t
  }
  if (D.key === 'oracle') {
    if (t === 'VARCHAR') return withLen('VARCHAR2', '255')
    if (t === 'CHAR') return withLen('CHAR', '1')
    if (t === 'INT' || t === 'INTEGER' || t === 'SERIAL' || t === 'INT4') return 'NUMBER(10)'
    if (t === 'BIGINT' || t === 'BIGSERIAL' || t === 'INT8') return 'NUMBER(19)'
    if (t === 'SMALLINT' || t === 'INT2' || t === 'TINYINT') return 'NUMBER(5)'
    if (t === 'NUMERIC' || t === 'DECIMAL') return len ? 'NUMBER(' + len + ')' : 'NUMBER'
    if (t === 'TEXT' || t === 'JSON' || t === 'JSONB') return 'CLOB'
    if (t === 'BOOLEAN') return 'NUMBER(1)'
    if (t === 'UUID') return 'VARCHAR2(36)'
    if (t === 'BYTEA') return 'BLOB'
    if (t === 'DOUBLE PRECISION' || t === 'DOUBLE') return 'BINARY_DOUBLE'
    if (t === 'DATETIME' || t === 'TIMESTAMPTZ') return 'TIMESTAMP'
    return len ? t + '(' + len + ')' : t
  }
  // sqlite
  if (INTS[t]) return 'INTEGER'
  if (t === 'VARCHAR' || t === 'CHAR' || t === 'TEXT' || t === 'UUID' || t === 'JSON' || t === 'JSONB') return 'TEXT'
  if (t === 'BOOLEAN') return 'INTEGER'
  if (t === 'NUMERIC' || t === 'DECIMAL') return 'NUMERIC'
  if (t === 'REAL' || t === 'FLOAT' || t === 'DOUBLE' || t === 'DOUBLE PRECISION') return 'REAL'
  if (t === 'BYTEA' || t === 'BLOB') return 'BLOB'
  return len ? t + '(' + len + ')' : t
}

// 既定値の式。nextval() は、シーケンスのないDBでは使えない
function defaultOf(D, c, warn) {
  var d = String(c.default || '').trim()
  if (!d) return ''
  if (D.key !== 'postgresql') {
    if (/^now\(\)$/i.test(d)) return 'CURRENT_TIMESTAMP'
    if (/nextval\s*\(/i.test(d)) {
      if (D.key === 'oracle') return d.replace(/nextval\s*\(\s*'([^']*)'(::\w+)?\s*\)/i, '$1.NEXTVAL')
      warn('⚠ ' + (c.physicalName || c.name) + ': nextval() の既定値は ' + D.label + ' では使えないため、省きました')
      return ''
    }
    d = d.replace(/::[a-z_ ]+(\([^)]*\))?/gi, '')
  }
  return d
}

// ---------- 名前 ----------
function tname(D, t) {
  return (t.schema ? D.q(t.schema) + '.' : '') + D.q(t.name)
}
function cname(D, c) {
  return D.q(c.physicalName || c.logicalName)
}
function commentText(c) {
  return c.comment || c.logicalName || ''
}

// ---------- 入力をそろえる ----------
function collect(src) {
  var out = []
  ;(src.entities || []).forEach(function (e) {
    out.push({ kind: e.kind === 'view' ? 'view' : 'table', id: e.id, schema: e.schema || '', name: e.physicalName || e.logicalName, e: e })
  })
  ;(src.sequences || []).forEach(function (s) {
    out.push({ kind: 'sequence', id: s.id, schema: s.schema || '', name: s.name, e: s })
  })
  return out
}

// 同じものを探す: まず id、残りは名前(スキーマが空のときは名前だけ)で
function pairUp(bs, ns, sameKind, sameName) {
  var pairs = []
  var left = ns.slice()
  var rest = []
  bs.forEach(function (b) {
    var i = -1
    for (var k = 0; k < left.length; k++) if (left[k].id === b.id && sameKind(b, left[k])) i = k
    if (i >= 0) {
      pairs.push({ b: b, n: left[i] })
      left.splice(i, 1)
    } else rest.push(b)
  })
  var removed = []
  rest.forEach(function (b) {
    var i = -1
    for (var k = 0; k < left.length && i < 0; k++) if (sameKind(b, left[k]) && sameName(b, left[k])) i = k
    if (i >= 0) {
      pairs.push({ b: b, n: left[i] })
      left.splice(i, 1)
    } else removed.push(b)
  })
  return { pairs: pairs, added: left, removed: removed }
}
function sameItemKind(a, b) {
  return a.kind === b.kind
}
function sameItemName(a, b) {
  return norm(a.name) === norm(b.name) && (!a.schema || !b.schema || norm(a.schema) === norm(b.schema))
}
function sameColKind() {
  return true
}
function sameColName(a, b) {
  return norm(a.physicalName) === norm(b.physicalName)
}

// ---------- SQLの部品 ----------
function colDef(D, c, warn, inlinePk) {
  var d = defaultOf(D, c, warn)
  var s = cname(D, c) + ' ' + typeOf(D, c)
  var notNull = c.notNull || c.pk
  if (D.key === 'postgresql') {
    s += c.identity ? ' GENERATED BY DEFAULT AS IDENTITY' : d ? ' DEFAULT ' + d : ''
    s += notNull ? ' NOT NULL' : ''
  } else if (D.key === 'oracle') {
    s += c.identity ? ' GENERATED BY DEFAULT AS IDENTITY' : d ? ' DEFAULT ' + d : ''
    s += notNull ? ' NOT NULL' : ''
  } else if (D.key === 'mysql') {
    s += notNull ? ' NOT NULL' : ''
    s += c.identity ? ' AUTO_INCREMENT' : d ? ' DEFAULT ' + d : ''
  } else {
    if (inlinePk && c.identity) return s + ' PRIMARY KEY AUTOINCREMENT'
    s += notNull ? ' NOT NULL' : ''
    s += d ? ' DEFAULT ' + d : ''
  }
  if (c.unique) s += ' UNIQUE'
  if (c.check) s += ' CHECK (' + c.check + ')'
  if (D.key === 'mysql' && commentText(c)) s += ' COMMENT ' + lit(commentText(c))
  return s
}

function fkSql(D, t, k, inline) {
  var target = (k.ref.schema ? D.q(k.ref.schema) + '.' : '') + D.q(k.ref.table)
  var name = k.name || 'fk_' + t.name + '_' + k.columns.join('_')
  var body =
    'CONSTRAINT ' + D.q(name) + ' FOREIGN KEY (' + k.columns.map(D.q).join(', ') + ') REFERENCES ' + target + ' (' + k.ref.columns.map(D.q).join(', ') + ')' +
    (k.onDelete ? ' ON DELETE ' + k.onDelete : '') +
    (k.onUpdate && D.key !== 'oracle' ? ' ON UPDATE ' + k.onUpdate : '')
  return inline ? body : 'ALTER TABLE ' + tname(D, t) + ' ADD ' + body + ';'
}
function fkDropSql(D, t, k) {
  var name = k.name || 'fk_' + t.name + '_' + k.columns.join('_')
  if (D.key === 'mysql') return 'ALTER TABLE ' + tname(D, t) + ' DROP FOREIGN KEY ' + D.q(name) + ';'
  return 'ALTER TABLE ' + tname(D, t) + ' DROP CONSTRAINT ' + D.q(name) + ';'
}
function ixName(t, x) {
  return x.name || t.name + '_' + x.columns.join('_') + (x.unique ? '_key' : '_idx')
}
function ixSql(D, t, x) {
  return 'CREATE ' + (x.unique ? 'UNIQUE ' : '') + 'INDEX ' + D.q(ixName(t, x)) + ' ON ' + tname(D, t) + ' (' + x.columns.map(D.q).join(', ') + ');'
}
function ixDropSql(D, t, x) {
  if (D.key === 'mysql') return 'DROP INDEX ' + D.q(ixName(t, x)) + ' ON ' + tname(D, t) + ';'
  return 'DROP INDEX ' + (D.key === 'sqlite' || !t.schema ? '' : D.q(t.schema) + '.') + D.q(ixName(t, x)) + ';'
}
function fkSig(k) {
  return norm(k.columns.join(',')) + '>' + norm(k.ref.schema) + '.' + norm(k.ref.table) + '(' + norm(k.ref.columns.join(',')) + ')' + (k.onDelete || '') + '/' + (k.onUpdate || '')
}
function ixSig(x) {
  return (x.unique ? 'U' : 'I') + '(' + norm(x.columns.join(',')) + ')'
}

function commentSqls(D, t, e) {
  var out = []
  if (!D.commentOn) return out
  if (e.comment) out.push('COMMENT ON TABLE ' + tname(D, t) + ' IS ' + lit(e.comment) + ';')
  e.columns.forEach(function (c) {
    if (commentText(c)) out.push('COMMENT ON COLUMN ' + tname(D, t) + '.' + cname(D, c) + ' IS ' + lit(commentText(c)) + ';')
  })
  return out
}

// CREATE TABLE(外部キー・インデックスは別。SQLiteだけ外部キーも中に書く)
function createTableSql(D, t, warn) {
  var e = t.e
  var pks = e.columns.filter(function (c) {
    return c.pk
  })
  var inlinePk = D.key === 'sqlite' && pks.length === 1 && pks[0].identity
  var lines = e.columns.map(function (c) {
    return '  ' + colDef(D, c, warn, inlinePk && c.pk)
  })
  if (pks.length && !inlinePk) lines.push('  PRIMARY KEY (' + pks.map(function (c) { return cname(D, c) }).join(', ') + ')')
  if (D.inlineFk)
    (e.foreignKeys || []).forEach(function (k) {
      lines.push('  ' + fkSql(D, t, k, true))
    })
  var sql = 'CREATE TABLE ' + tname(D, t) + ' (\n' + lines.join(',\n') + '\n)' + (D.key === 'mysql' && e.comment ? ' COMMENT=' + lit(e.comment) : '') + ';'
  return [sql].concat(commentSqls(D, t, e))
}

// ---------- 変更の項目 ----------
// phase: 実行の順番(小さいほど先)。up / down: 流すSQLと、元に戻すSQL。
var PHASE = { dropFk: 10, dropIx: 11, seqCreate: 20, rename: 30, create: 40, seqOwn: 45, alter: 50, seqAlter: 55, addIx: 60, addFk: 70, drop: 80, seqDrop: 85 }


// ---------- DBに依存しない変更の記述(Liquibase YAML 用) ----------
function sch(t, key) {
  var o = {}
  if (t.schema) o[key || 'schemaName'] = t.schema
  return o
}
function mix() {
  var o = {}
  for (var i = 0; i < arguments.length; i++) for (var k in arguments[i]) if (arguments[i][k] !== undefined) o[k] = arguments[i][k]
  return o
}
function rawType(c) {
  var t = c.type || 'TEXT'
  return c.length ? t + '(' + c.length + ')' : t
}
// 既定値: 数値・真偽・文字列・式(関数など)に分ける
function lbDefault(c) {
  var d = String(c.default || '').trim()
  if (!d) return {}
  if (/^-?\d+(\.\d+)?$/.test(d)) return { defaultValueNumeric: Number(d) }
  if (/^(true|false)$/i.test(d)) return { defaultValueBoolean: d.toLowerCase() === 'true' }
  var m = /^'((?:[^']|'')*)'(::[\w ]+)?$/.exec(d)
  if (m) return { defaultValue: m[1].replace(/''/g, "'") }
  return { defaultValueComputed: d }
}
function lbColumn(c, withRemarks) {
  var cons = {}
  if (c.pk) cons.primaryKey = true
  if (c.notNull || c.pk) cons.nullable = false
  if (c.unique) cons.unique = true
  var o = { name: c.physicalName || c.logicalName, type: rawType(c) }
  if (c.identity) o.autoIncrement = true
  else o = mix(o, lbDefault(c))
  if (withRemarks && commentText(c)) o.remarks = commentText(c)
  if (Object.keys(cons).length) o.constraints = cons
  return o
}
function opCreateTable(t) {
  var e = t.e
  return { createTable: mix(sch(t), { tableName: t.name, remarks: e.comment || undefined, columns: e.columns.map(function (c) { return { column: lbColumn(c, true) } }) }) }
}
function opDropTable(t) {
  return { dropTable: mix(sch(t), { tableName: t.name }) }
}
function opAddColumn(t, c) {
  return { addColumn: mix(sch(t), { tableName: t.name, columns: [{ column: lbColumn(c, true) }] }) }
}
function opDropColumn(t, c) {
  return { dropColumn: mix(sch(t), { tableName: t.name, columnName: c.physicalName }) }
}
function opFk(t, k) {
  return {
    addForeignKeyConstraint: mix(sch(t, 'baseTableSchemaName'), {
      baseTableName: t.name,
      baseColumnNames: k.columns.join(','),
      constraintName: k.name || 'fk_' + t.name + '_' + k.columns.join('_'),
      referencedTableSchemaName: k.ref.schema || undefined,
      referencedTableName: k.ref.table,
      referencedColumnNames: k.ref.columns.join(','),
      onDelete: k.onDelete || undefined,
      onUpdate: k.onUpdate || undefined
    })
  }
}
function opFkDrop(t, k) {
  return { dropForeignKeyConstraint: mix(sch(t, 'baseTableSchemaName'), { baseTableName: t.name, constraintName: k.name || 'fk_' + t.name + '_' + k.columns.join('_') }) }
}
function opIx(t, x) {
  return { createIndex: mix(sch(t), { tableName: t.name, indexName: ixName(t, x), unique: x.unique ? true : undefined, columns: x.columns.map(function (n) { return { column: { name: n } } }) }) }
}
function opIxDrop(t, x) {
  return { dropIndex: mix(sch(t), { tableName: t.name, indexName: ixName(t, x) }) }
}
function opSeqCreate(t, q) {
  return {
    createSequence: mix(sch(t), {
      sequenceName: t.name,
      dataType: q.type || undefined,
      startValue: q.start ? Number(q.start) : undefined,
      incrementBy: q.increment ? Number(q.increment) : undefined,
      minValue: q.min ? Number(q.min) : undefined,
      maxValue: q.max ? Number(q.max) : undefined,
      cacheSize: q.cache ? Number(q.cache) : undefined,
      cycle: q.cycle ? true : undefined
    })
  }
}
function opSeqDrop(t) {
  return { dropSequence: mix(sch(t), { sequenceName: t.name }) }
}
function opSeqAlter(t, from, to) {
  var o = {}
  if (to.increment !== from.increment && to.increment) o.incrementBy = Number(to.increment)
  if (to.min !== from.min && to.min) o.minValue = Number(to.min)
  if (to.max !== from.max && to.max) o.maxValue = Number(to.max)
  if (to.cache !== from.cache && to.cache) o.cacheSize = Number(to.cache)
  if (!!to.cycle !== !!from.cycle) o.cycle = !!to.cycle
  return Object.keys(o).length ? { alterSequence: mix(sch(t), { sequenceName: t.name }, o) } : null
}
function opRenameTable(from, to) {
  return { renameTable: mix(sch(to), { oldTableName: from.name, newTableName: to.name }) }
}
function opRenameColumn(t, from, to, c) {
  return { renameColumn: mix(sch(t), { tableName: t.name, oldColumnName: from, newColumnName: to, columnDataType: rawType(c) }) }
}
function opPk(t, cols, on) {
  return on
    ? { addPrimaryKey: mix(sch(t), { tableName: t.name, columnNames: cols.join(','), constraintName: t.name + '_pkey' }) }
    : { dropPrimaryKey: mix(sch(t), { tableName: t.name, constraintName: t.name + '_pkey' }) }
}
function opTableRemarks(t, text) {
  return { setTableRemarks: mix(sch(t), { tableName: t.name, remarks: text || '' }) }
}
// 列 from を to に変える変更(同じ列名で)
function colChangeOps(D, t, from, to) {
  var a = colAttrs(from)
  var b = colAttrs(to)
  var n = to.physicalName
  var base = mix(sch(t), { tableName: t.name, columnName: n })
  var out = []
  if (a.type !== b.type) out.push({ modifyDataType: mix(base, { newDataType: rawType(to) }) })
  if (a.notNull !== b.notNull) out.push(b.notNull ? { addNotNullConstraint: mix(base, { columnDataType: rawType(to) }) } : { dropNotNullConstraint: mix(base, { columnDataType: rawType(to) }) })
  if (a.identity !== b.identity && b.identity) out.push({ addAutoIncrement: mix(base, { columnDataType: rawType(to) }) })
  if (a.def !== b.def && !b.identity) {
    var d = lbDefault(to)
    out.push(Object.keys(d).length ? { addDefaultValue: mix(base, d, { columnDataType: rawType(to) }) } : { dropDefaultValue: mix(base, { columnDataType: rawType(to) }) })
  }
  if (a.unique !== b.unique) {
    var cn = t.name + '_' + n + '_key'
    out.push(b.unique ? { addUniqueConstraint: mix(sch(t), { tableName: t.name, columnNames: n, constraintName: cn }) } : { dropUniqueConstraint: mix(sch(t), { tableName: t.name, constraintName: cn }) })
  }
  if (a.check !== b.check) {
    var T = tname(D, t)
    out.push({ sql: { sql: b.check ? 'ALTER TABLE ' + T + ' ADD CHECK (' + b.check + ')' : 'ALTER TABLE ' + T + ' DROP CONSTRAINT ' + D.q(t.name + '_' + n + '_check'), dbms: D.key } })
  }
  if (a.comment !== b.comment) out.push({ setColumnRemarks: mix(base, { remarks: b.comment, columnDataType: rawType(to) }) })
  return out
}

function diffAll(before, now, D, warnings) {
  var items = []
  var add = function (phase, label, up, down, ops) {
    items.push({ phase: phase, label: label, up: up, down: down || [], ops: ops, order: items.length })
  }
  var warn = function (m) {
    if (warnings.indexOf(m) < 0) warnings.push(m)
  }
  var pairs = pairUp(collect(before), collect(now), sameItemKind, sameItemName)
  var seqSkipped = false
  var noSeq = function () {
    if (!seqSkipped) warn('⚠ ' + D.label + ' にはシーケンスがないため、シーケンスの差分は SQL にしていません')
    seqSkipped = true
  }

  pairs.added.forEach(function (n) {
    var t = tOf(n)
    if (n.kind === 'sequence') {
      if (!D.sequences) return noSeq()
      add(PHASE.seqCreate, '＋ シーケンス追加 ' + t.name, [seqCreate(D, n.e, t)], [seqDrop(D, t)], { up: [opSeqCreate(t, n.e)], down: [opSeqDrop(t)] })
      seqAfter(D, n.e, t).forEach(function (s) {
        add(PHASE.seqOwn, '＋ シーケンスの所有・コメント ' + t.name, [s])
      })
    } else if (n.kind === 'view') {
      add(PHASE.create, '＋ VIEW追加 ' + t.name, ['-- VIEW ' + tname(D, t) + ' を追加: SELECT の中身は WebUML では持っていないため、手で書いてください', '-- CREATE VIEW ' + tname(D, t) + ' AS SELECT ... ;'], ['DROP VIEW ' + tname(D, t) + ';'], { up: [], down: [{ dropView: mix(sch(t), { viewName: t.name }) }] })
      warn('⚠ VIEW ' + t.name + ': 定義(SELECT)を WebUML は持っていないため、SQL は手で書く必要があります')
    } else {
      add(PHASE.create, '＋ テーブル追加 ' + t.name, createTableSql(D, t, warn), ['DROP TABLE ' + tname(D, t) + ';'], { up: [opCreateTable(t)], down: [opDropTable(t)] })
      if (!(D.inlineFk && !D.abstract))
        (n.e.foreignKeys || []).forEach(function (k) {
          add(PHASE.addFk, '＋ 外部キー追加 ' + t.name + ' (' + k.columns.join(', ') + ')', [fkSql(D, t, k)], [fkDropSql(D, t, k)], { up: [opFk(t, k)], down: [opFkDrop(t, k)] })
        })
      indexesOf(n.e, t).forEach(function (x) {
        add(PHASE.addIx, '＋ インデックス追加 ' + ixName(t, x), [ixSql(D, t, x)], [ixDropSql(D, t, x)], { up: [opIx(t, x)], down: [opIxDrop(t, x)] })
      })
    }
  })

  pairs.removed.forEach(function (b) {
    var t = tOf(b)
    if (b.kind === 'sequence') {
      if (!D.sequences) return noSeq()
      add(PHASE.seqDrop, '－ シーケンス削除 ' + t.name, [seqDrop(D, t)], [seqCreate(D, b.e, t)], { up: [opSeqDrop(t)], down: [opSeqCreate(t, b.e)] })
    } else if (b.kind === 'view') {
      add(PHASE.drop, '－ VIEW削除 ' + t.name, ['DROP VIEW ' + tname(D, t) + ';'], ['-- VIEW ' + tname(D, t) + ' を戻す場合は、元の SELECT を手で書いてください'], { up: [{ dropView: mix(sch(t), { viewName: t.name }) }], down: [] })
    } else {
      add(PHASE.drop, '－ テーブル削除 ' + t.name, ['DROP TABLE ' + tname(D, t) + ';'], createTableSql(D, t, warn), { up: [opDropTable(t)], down: [opCreateTable(t)] })
    }
  })

  pairs.pairs.forEach(function (p) {
    var b = tOf(p.b)
    var n = tOf(p.n)
    if (p.n.kind === 'sequence') return diffSequence(D, add, noSeq, p.b, p.n, b, n)
    if (p.n.kind === 'view') {
      if (norm(b.name) !== norm(n.name)) add(PHASE.rename, '～ VIEW名の変更 ' + b.name + ' → ' + n.name, ['ALTER VIEW ' + tname(D, b) + ' RENAME TO ' + D.q(n.name) + ';'], ['ALTER VIEW ' + tname(D, n) + ' RENAME TO ' + D.q(b.name) + ';'], { up: [{ renameView: mix(sch(n), { oldViewName: b.name, newViewName: n.name }) }], down: [{ renameView: mix(sch(n), { oldViewName: n.name, newViewName: b.name }) }] })
      return
    }
    diffTable(D, add, warn, p.b, p.n, b, n)
  })

  return items
}

function tOf(it) {
  return { schema: it.schema, name: it.name, e: it.e }
}
function indexesOf(e, t) {
  return (e.indexes || []).filter(function (x) {
    return x.columns.length
  })
}

// ---------- シーケンス ----------
function seqCreate(D, s, t) {
  var o = []
  if (D.key === 'postgresql' && s.type) o.push('AS ' + s.type)
  if (D.key === 'oracle') {
    if (s.start) o.push('START WITH ' + s.start)
    if (s.increment) o.push('INCREMENT BY ' + s.increment)
    if (s.min) o.push('MINVALUE ' + s.min)
    if (s.max) o.push('MAXVALUE ' + s.max)
    if (s.cache) o.push('CACHE ' + s.cache)
    if (s.cycle) o.push('CYCLE')
  } else {
    if (s.increment) o.push('INCREMENT BY ' + s.increment)
    if (s.min) o.push('MINVALUE ' + s.min)
    if (s.max) o.push('MAXVALUE ' + s.max)
    if (s.start) o.push('START WITH ' + s.start)
    if (s.cache) o.push('CACHE ' + s.cache)
    if (s.cycle) o.push('CYCLE')
  }
  return 'CREATE SEQUENCE ' + tname(D, t) + (o.length ? ' ' + o.join(' ') : '') + ';'
}
function seqDrop(D, t) {
  return 'DROP SEQUENCE ' + tname(D, t) + ';'
}
function seqAfter(D, s, t) {
  var out = []
  if (D.key === 'postgresql' && s.ownedBy) out.push('ALTER SEQUENCE ' + tname(D, t) + ' OWNED BY ' + (s.ownedBy.schema ? D.q(s.ownedBy.schema) + '.' : '') + D.q(s.ownedBy.table) + '.' + D.q(s.ownedBy.column) + ';')
  if (D.key === 'postgresql' && s.comment) out.push('COMMENT ON SEQUENCE ' + tname(D, t) + ' IS ' + lit(s.comment) + ';')
  return out
}
function diffSequence(D, add, noSeq, pb, pn, b, n) {
  if (!D.sequences) return noSeq()
  var ups = []
  var downs = []
  var upOps = []
  var downOps = []
  var notes = []
  if (norm(b.name) !== norm(n.name)) {
    ups.push('ALTER SEQUENCE ' + tname(D, b) + ' RENAME TO ' + D.q(n.name) + ';')
    downs.push('ALTER SEQUENCE ' + tname(D, n) + ' RENAME TO ' + D.q(b.name) + ';')
    upOps.push({ renameSequence: mix(sch(b), { oldSequenceName: b.name, newSequenceName: n.name }) })
    downOps.push({ renameSequence: mix(sch(n), { oldSequenceName: n.name, newSequenceName: b.name }) })
    notes.push('名前 ' + b.name + ' → ' + n.name)
  }
  var alter = function (from, to, t) {
    var o = []
    if (to.increment !== from.increment && to.increment) o.push('INCREMENT BY ' + to.increment)
    if (to.min !== from.min && to.min) o.push('MINVALUE ' + to.min)
    if (to.max !== from.max && to.max) o.push('MAXVALUE ' + to.max)
    if (D.key === 'postgresql' && to.start !== from.start && to.start) o.push('START WITH ' + to.start)
    if (to.cache !== from.cache && to.cache) o.push('CACHE ' + to.cache)
    if (!!to.cycle !== !!from.cycle) o.push(to.cycle ? 'CYCLE' : 'NO' + (D.key === 'oracle' ? '' : ' ') + 'CYCLE')
    if (D.key === 'postgresql' && to.type !== from.type && to.type) o.push('AS ' + to.type)
    return o.length ? 'ALTER SEQUENCE ' + tname(D, t) + ' ' + o.join(' ') + ';' : ''
  }
  var up = alter(pb.e, pn.e, n)
  if (up) {
    ups.push(up)
    var dn = alter(pn.e, pb.e, n)
    if (dn) downs.push(dn)
    var uo = opSeqAlter(n, pb.e, pn.e)
    var dO = opSeqAlter(n, pn.e, pb.e)
    if (uo) upOps.push(uo)
    if (dO) downOps.push(dO)
    notes.push('オプションの変更')
  }
  if (D.key === 'oracle' && pn.e.start !== pb.e.start) notes.push('⚠ 開始値の変更は Oracle の ALTER SEQUENCE では指定できません')
  if (ups.length) add(PHASE.seqAlter, '～ シーケンス変更 ' + n.name + '(' + notes.join('、') + ')', ups, downs, { up: upOps, down: downOps })
}

// ---------- テーブル ----------
function colAttrs(c) {
  return {
    type: norm(c.type) + '|' + (c.length || ''),
    notNull: !!(c.notNull || c.pk),
    def: String(c.default || '').trim(),
    identity: !!c.identity,
    unique: !!c.unique,
    check: c.check || '',
    comment: commentText(c)
  }
}

function pkOf(e) {
  return e.columns
    .filter(function (c) {
      return c.pk
    })
    .map(function (c) {
      return c.physicalName
    })
}

// 列 from を to に変えるSQL(同じ列名で)。SQLiteでは使わない(作り直しにするため)
function colChangeSqls(D, t, from, to, warn) {
  var a = colAttrs(from)
  var b = colAttrs(to)
  var T = tname(D, t)
  var C = cname(D, to)
  var out = []
  var typeTxt = typeOf(D, to)
  var d = defaultOf(D, to, warn)
  if (D.key === 'postgresql') {
    if (a.type !== b.type) out.push('ALTER TABLE ' + T + ' ALTER COLUMN ' + C + ' TYPE ' + typeTxt + ';')
    if (a.notNull !== b.notNull) out.push('ALTER TABLE ' + T + ' ALTER COLUMN ' + C + (b.notNull ? ' SET NOT NULL;' : ' DROP NOT NULL;'))
    if (a.identity !== b.identity) out.push('ALTER TABLE ' + T + ' ALTER COLUMN ' + C + (b.identity ? ' ADD GENERATED BY DEFAULT AS IDENTITY;' : ' DROP IDENTITY;'))
    if (a.def !== b.def && !b.identity) out.push('ALTER TABLE ' + T + ' ALTER COLUMN ' + C + (d ? ' SET DEFAULT ' + d + ';' : ' DROP DEFAULT;'))
  } else if (D.key === 'mysql') {
    if (a.type !== b.type || a.notNull !== b.notNull || a.identity !== b.identity || a.def !== b.def || a.comment !== b.comment) out.push('ALTER TABLE ' + T + ' MODIFY COLUMN ' + colDef(D, { physicalName: to.physicalName, logicalName: to.logicalName, type: to.type, length: to.length, notNull: to.notNull, pk: to.pk, identity: to.identity, default: to.default, comment: to.comment }, warn) + ';')
  } else if (D.key === 'oracle') {
    var parts = []
    if (a.type !== b.type) parts.push(typeTxt)
    if (a.def !== b.def && !b.identity) parts.push(d ? 'DEFAULT ' + d : 'DEFAULT NULL')
    if (a.notNull !== b.notNull) parts.push(b.notNull ? 'NOT NULL' : 'NULL')
    if (parts.length) out.push('ALTER TABLE ' + T + ' MODIFY (' + C + ' ' + parts.join(' ') + ');')
    if (a.identity !== b.identity) warn('⚠ ' + to.physicalName + ': 既存の列の自動採番の変更は Oracle では ALTER で行えないため、手で対応してください')
  }
  if (a.unique !== b.unique) {
    if (b.unique) out.push('ALTER TABLE ' + T + ' ADD UNIQUE (' + C + ');')
    else if (D.key === 'mysql') out.push('ALTER TABLE ' + T + ' DROP INDEX ' + C + ';')
    else if (D.key === 'oracle') out.push('ALTER TABLE ' + T + ' DROP UNIQUE (' + C + ');')
    else out.push('ALTER TABLE ' + T + ' DROP CONSTRAINT ' + D.q(t.name + '_' + to.physicalName + '_key') + ';')
  }
  if (a.check !== b.check) {
    if (b.check) out.push('ALTER TABLE ' + T + ' ADD CHECK (' + b.check + ');')
    else if (a.check) {
      if (D.key === 'mysql') out.push('ALTER TABLE ' + T + ' DROP CHECK ' + D.q(t.name + '_' + to.physicalName + '_check') + ';')
      else out.push('ALTER TABLE ' + T + ' DROP CONSTRAINT ' + D.q(t.name + '_' + to.physicalName + '_check') + ';')
      warn('⚠ ' + t.name + '.' + to.physicalName + ': CHECK 制約を消す SQL は、制約名が ' + t.name + '_' + to.physicalName + '_check の前提です。実際の名前に合わせてください')
    }
  }
  if (D.commentOn && a.comment !== b.comment) out.push('COMMENT ON COLUMN ' + T + '.' + C + ' IS ' + lit(b.comment) + ';')
  return out
}

function addColumnSql(D, t, c, warn) {
  var def = colDef(D, c, warn)
  var out = ['ALTER TABLE ' + tname(D, t) + ' ADD ' + (D.key === 'oracle' ? '(' + def + ')' : 'COLUMN ' + def) + ';']
  if (D.commentOn && commentText(c)) out.push('COMMENT ON COLUMN ' + tname(D, t) + '.' + cname(D, c) + ' IS ' + lit(commentText(c)) + ';')
  return out
}
function dropColumnSql(D, t, c) {
  return 'ALTER TABLE ' + tname(D, t) + ' DROP COLUMN ' + cname(D, c) + ';'
}
function renameColumnSql(D, t, from, to) {
  return 'ALTER TABLE ' + tname(D, t) + ' RENAME COLUMN ' + D.q(from) + ' TO ' + D.q(to) + ';'
}

function pkSqls(D, t, cols, drop) {
  var T = tname(D, t)
  if (drop) return [D.key === 'postgresql' ? 'ALTER TABLE ' + T + ' DROP CONSTRAINT ' + D.q(t.name + '_pkey') + ';' : 'ALTER TABLE ' + T + ' DROP PRIMARY KEY;']
  return ['ALTER TABLE ' + T + ' ADD PRIMARY KEY (' + cols.map(D.q).join(', ') + ');']
}

function diffTable(D, add, warn, pb, pn, b, n) {
  var tb = pb.e
  var tn = pn.e
  var nameChanged = norm(b.name) !== norm(n.name)
  if (nameChanged) {
    var rn = D.key === 'mysql' ? 'RENAME TABLE ' + tname(D, b) + ' TO ' + D.q(n.name) + ';' : 'ALTER TABLE ' + tname(D, b) + ' RENAME TO ' + D.q(n.name) + ';'
    var rb = D.key === 'mysql' ? 'RENAME TABLE ' + tname(D, n) + ' TO ' + D.q(b.name) + ';' : 'ALTER TABLE ' + tname(D, n) + ' RENAME TO ' + D.q(b.name) + ';'
    add(PHASE.rename, '～ テーブル名の変更 ' + b.name + ' → ' + n.name, [rn], [rb], { up: [opRenameTable(b, n)], down: [opRenameTable(n, b)] })
  }
  // 以降は、名前を変えた後のテーブルに対するSQL
  var T = n
  var cp = pairUp(
    tb.columns.map(function (c) {
      return { id: c.id, physicalName: c.physicalName, c: c }
    }),
    tn.columns.map(function (c) {
      return { id: c.id, physicalName: c.physicalName, c: c }
    }),
    sameColKind,
    sameColName
  )
  var fkB = (tb.foreignKeys || []).map(function (k) { return { k: k, sig: fkSig(k) } })
  var fkN = (tn.foreignKeys || []).map(function (k) { return { k: k, sig: fkSig(k) } })
  var fkAdded = fkN.filter(function (x) { return !fkB.some(function (y) { return y.sig === x.sig }) })
  var fkRemoved = fkB.filter(function (x) { return !fkN.some(function (y) { return y.sig === x.sig }) })
  var ixB = indexesOf(tb, b).map(function (x) { return { x: x, sig: ixSig(x) } })
  var ixN = indexesOf(tn, n).map(function (x) { return { x: x, sig: ixSig(x) } })
  var ixAdded = ixN.filter(function (x) { return !ixB.some(function (y) { return y.sig === x.sig }) })
  var ixRemoved = ixB.filter(function (x) { return !ixN.some(function (y) { return y.sig === x.sig }) })

  var pkChanged = pkOf(tb).join(',').toLowerCase() !== pkOf(tn).join(',').toLowerCase()
  var changedCols = []
  cp.pairs.forEach(function (p) {
    var a = colAttrs(p.b.c)
    var c = colAttrs(p.n.c)
    var diff = a.type !== c.type || a.notNull !== c.notNull || a.def !== c.def || a.identity !== c.identity || a.unique !== c.unique || a.check !== c.check || a.comment !== c.comment
    if (diff) changedCols.push(p)
  })
  var tableComment = (tb.comment || '') !== (tn.comment || '')

  if (D.key === 'sqlite' && !D.abstract) {
    // SQLiteは列の変更・制約の増減ができないので、作り直す
    var needRebuild = pkChanged || changedCols.length > 0 || fkAdded.length > 0 || fkRemoved.length > 0
    cp.added.forEach(function (x) {
      if (needRebuild) return
      add(PHASE.alter, '＋ カラム追加 ' + n.name + '.' + x.c.physicalName, addColumnSql(D, T, x.c, warn), [dropColumnSql(D, T, x.c)])
    })
    cp.removed.forEach(function (x) {
      if (needRebuild) return
      add(PHASE.alter, '－ カラム削除 ' + n.name + '.' + x.physicalName, [dropColumnSql(D, T, x.c)], addColumnSql(D, T, x.c, warn))
    })
    cp.pairs.forEach(function (p) {
      if (needRebuild || norm(p.b.physicalName) === norm(p.n.physicalName)) return
      add(PHASE.alter, '～ カラム名の変更 ' + n.name + '.' + p.b.physicalName + ' → ' + p.n.physicalName, [renameColumnSql(D, T, p.b.physicalName, p.n.physicalName)], [renameColumnSql(D, T, p.n.physicalName, p.b.physicalName)])
    })
    if (needRebuild) {
      var why = []
      if (pkChanged) why.push('主キー')
      if (changedCols.length) why.push('カラムの型・NULL・既定値など')
      if (fkAdded.length || fkRemoved.length) why.push('外部キー')
      var swap = cp.pairs.map(function (p) { return { b: p.n, n: p.b } })
      add(PHASE.alter, '～ テーブル作り直し ' + n.name + '(' + why.join('、') + ' の変更。SQLite は ALTER で変えられないため)', rebuildSql(D, T, tb, tn, cp.pairs, warn), rebuildSql(D, T, tn, tb, swap, warn))
      // 作り直すと、テーブルのインデックスは消える。今のインデックスを全部作り直す
      ixN.forEach(function (x) { add(PHASE.addIx, '＋ インデックス(作り直し) ' + ixName(n, x.x), [ixSql(D, n, x.x)], [ixDropSql(D, n, x.x)]) })
      return
    }
  } else {
    fkRemoved.forEach(function (x) {
      add(PHASE.dropFk, '－ 外部キー削除 ' + n.name + ' (' + x.k.columns.join(', ') + ')', [fkDropSql(D, T, x.k)], [fkSql(D, T, x.k)], { up: [opFkDrop(T, x.k)], down: [opFk(T, x.k)] })
    })
    cp.pairs.forEach(function (p) {
      if (norm(p.b.physicalName) !== norm(p.n.physicalName)) add(PHASE.alter, '～ カラム名の変更 ' + n.name + '.' + p.b.physicalName + ' → ' + p.n.physicalName, [renameColumnSql(D, T, p.b.physicalName, p.n.physicalName)], [renameColumnSql(D, T, p.n.physicalName, p.b.physicalName)], { up: [opRenameColumn(T, p.b.physicalName, p.n.physicalName, p.n.c)], down: [opRenameColumn(T, p.n.physicalName, p.b.physicalName, p.b.c)] })
    })
    if (pkChanged && pkOf(tb).length) add(PHASE.alter, '～ 主キーの削除 ' + n.name + ' (' + pkOf(tb).join(', ') + ')', pkSqls(D, T, [], true), pkSqls(D, T, pkOf(tb), false), { up: [opPk(T, [], false)], down: [opPk(T, pkOf(tb), true)] })
    cp.removed.forEach(function (x) {
      add(PHASE.alter, '－ カラム削除 ' + n.name + '.' + x.physicalName, [dropColumnSql(D, T, x.c)], addColumnSql(D, T, x.c, warn), { up: [opDropColumn(T, x.c)], down: [opAddColumn(T, x.c)] })
    })
    cp.added.forEach(function (x) {
      add(PHASE.alter, '＋ カラム追加 ' + n.name + '.' + x.c.physicalName, addColumnSql(D, T, x.c, warn), [dropColumnSql(D, T, x.c)], { up: [opAddColumn(T, x.c)], down: [opDropColumn(T, x.c)] })
    })
    changedCols.forEach(function (p) {
      var up = colChangeSqls(D, T, p.b.c, p.n.c, warn)
      var down = colChangeSqls(D, T, p.n.c, p.b.c, warn)
      var opsUp = colChangeOps(D, T, p.b.c, p.n.c)
      if (up.length || opsUp.length) add(PHASE.alter, '～ カラム変更 ' + n.name + '.' + p.n.physicalName + '(' + colChangeWords(p.b.c, p.n.c) + ')', up, down, { up: opsUp, down: colChangeOps(D, T, p.n.c, p.b.c) })
    })
    if (pkChanged && pkOf(tn).length) add(PHASE.alter + 1, '～ 主キーの設定 ' + n.name + ' (' + pkOf(tn).join(', ') + ')', pkSqls(D, T, pkOf(tn), false), pkSqls(D, T, [], true), { up: [opPk(T, pkOf(tn), true)], down: [opPk(T, [], false)] })
    if (tableComment && (D.key !== 'sqlite' || D.abstract))
      add(PHASE.alter + 2, '～ テーブルのコメント変更 ' + n.name, [D.key === 'mysql' ? 'ALTER TABLE ' + tname(D, T) + ' COMMENT = ' + lit(tn.comment || '') + ';' : 'COMMENT ON TABLE ' + tname(D, T) + ' IS ' + lit(tn.comment || '') + ';'], [D.key === 'mysql' ? 'ALTER TABLE ' + tname(D, T) + ' COMMENT = ' + lit(tb.comment || '') + ';' : 'COMMENT ON TABLE ' + tname(D, T) + ' IS ' + lit(tb.comment || '') + ';'], { up: [opTableRemarks(T, tn.comment)], down: [opTableRemarks(T, tb.comment)] })
    fkAdded.forEach(function (x) {
      add(PHASE.addFk, '＋ 外部キー追加 ' + n.name + ' (' + x.k.columns.join(', ') + ')', [fkSql(D, T, x.k)], [fkDropSql(D, T, x.k)], { up: [opFk(T, x.k)], down: [opFkDrop(T, x.k)] })
    })
  }
  ixRemoved.forEach(function (x) {
    add(PHASE.dropIx, '－ インデックス削除 ' + ixName(n, x.x), [ixDropSql(D, T, x.x)], [ixSql(D, T, x.x)], { up: [opIxDrop(T, x.x)], down: [opIx(T, x.x)] })
  })
  ixAdded.forEach(function (x) {
    add(PHASE.addIx, '＋ インデックス追加 ' + ixName(n, x.x), [ixSql(D, T, x.x)], [ixDropSql(D, T, x.x)], { up: [opIx(T, x.x)], down: [opIxDrop(T, x.x)] })
  })
}

function colChangeWords(a, b) {
  var x = colAttrs(a)
  var y = colAttrs(b)
  var w = []
  if (x.type !== y.type) w.push('型')
  if (x.notNull !== y.notNull) w.push('NOT NULL')
  if (x.def !== y.def) w.push('既定値')
  if (x.identity !== y.identity) w.push('自動採番')
  if (x.unique !== y.unique) w.push('UNIQUE')
  if (x.check !== y.check) w.push('CHECK')
  if (x.comment !== y.comment) w.push('コメント')
  return w.join('、')
}

// SQLite: 新しい定義で作って、データを移して、入れ替える
function rebuildSql(D, t, from, to, pairs, warn) {
  var tmp = { schema: t.schema, name: t.name + '__new', e: to }
  var create = createTableSql(D, { schema: t.schema, name: tmp.name, e: to }, warn)[0]
  var cols = pairs.map(function (p) {
    return { from: p.b.c, to: p.n.c }
  })
  var out = ['PRAGMA foreign_keys=off;', create]
  if (cols.length)
    out.push('INSERT INTO ' + tname(D, tmp) + ' (' + cols.map(function (x) { return cname(D, x.to) }).join(', ') + ') SELECT ' + cols.map(function (x) { return cname(D, x.from) }).join(', ') + ' FROM ' + tname(D, { schema: t.schema, name: from === to ? t.name : t.name, e: from }) + ';')
  out.push('DROP TABLE ' + tname(D, { schema: t.schema, name: t.name, e: from }) + ';')
  out.push('ALTER TABLE ' + tname(D, tmp) + ' RENAME TO ' + D.q(t.name) + ';')
  out.push('PRAGMA foreign_keys=on;')
  return out
}

// ---------- 出力 ----------
function stamp() {
  var d = new Date()
  var p = function (n, w) {
    return ('0000' + n).slice(-(w || 2))
  }
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds())
}

// SQL文字列を、Liquibase の sql 変更にする(--で始まる行だけのものは捨てる)
function sqlOps(list, dbKey) {
  return (list || [])
    .filter(function (q) {
      return String(q).split('\n').some(function (l) {
        return l.trim() && l.trim().indexOf('--') !== 0
      })
    })
    .map(function (q) {
      return { sql: { sql: String(q).replace(/;\s*$/, ''), dbms: dbKey } }
    })
}
function scalar(v) {
  return typeof v === 'string' ? JSON.stringify(v) : String(v)
}
// 小さなYAML出力(オブジェクト・配列・文字列・数値・真偽)
function yml(v, ind) {
  var pad = new Array(ind + 1).join(' ')
  var out = []
  if (Array.isArray(v)) {
    v.forEach(function (it) {
      if (it && typeof it === 'object') {
        var sub = yml(it, ind + 2)
        sub[0] = pad + '- ' + sub[0].slice(ind + 2)
        out = out.concat(sub)
      } else out.push(pad + '- ' + scalar(it))
    })
    return out
  }
  Object.keys(v).forEach(function (k) {
    var x = v[k]
    if (x === undefined) return
    if (x && typeof x === 'object') {
      if (Array.isArray(x) && !x.length) return
      out.push(pad + k + ':')
      out = out.concat(yml(x, ind + 2))
    } else out.push(pad + k + ': ' + scalar(x))
  })
  return out
}

function run(input) {
  var opts = input.options || {}
  var dbKey = opts.db || 'postgresql'
  var format = opts.format || 'sql'
  var D = DIALECTS[dbKey]
  if (!D) throw new Error('未対応のDB種別です: ' + dbKey)
  D.key = dbKey
  D.abstract = format === 'liquibase-yaml'
  if (!input.before) throw new Error('改修前のファイル(.webuml)を選んでください')

  var warnings = []
  var items = diffAll(input.before, input, D, warnings)
  items.sort(function (a, b) {
    return a.phase - b.phase || a.order - b.order
  })
  var notes = items.map(function (i) {
    return i.label
  })
  warnings.forEach(function (w) {
    notes.push(w)
  })
  var head = '改修前: ' + (input.before.project.name || '(名前なし)') + ' → 今: ' + (input.project.name || '(名前なし)') + ' / ' + D.label
  if (!items.length) return { type: 'text', title: '差分はありません', language: 'sql', text: '-- ' + head + '\n-- 差分はありません\n', notes: notes.length ? notes : ['差分はありません'] }

  var ts = stamp()
  var text
  var filename
  var fmtLabel
  if (format === 'liquibase-yaml') {
    fmtLabel = 'Liquibase YAML'
    var sets = []
    items.forEach(function (it, i) {
      var up = it.ops ? it.ops.up : sqlOps(it.up, dbKey)
      var down = it.ops ? it.ops.down : sqlOps(it.down, dbKey)
      if (!up.length) return
      var cs = { id: ts + '-' + (i + 1), author: 'webuml', comment: it.label, changes: up }
      if (down.length) cs.rollback = down
      sets.push({ changeSet: cs })
    })
    text = '# ' + head + '\n# DBに依存しない変更の記述(Liquibase)。DB種別は、シーケンスの有無などDB固有の扱いの判定だけに使っています\n' + yml({ databaseChangeLog: sets }, 0).join('\n') + '\n'
    filename = 'changelog-' + ts + '.yaml'
    if (!sets.length) throw new Error('YAMLにできる変更がありません(VIEW の SELECT など、手で書く部分だけの差分です)')
  } else if (format === 'liquibase') {
    fmtLabel = 'Liquibase'
    text = '--liquibase formatted sql\n-- ' + head + '\n'
    items.forEach(function (it, i) {
      text += '\n--changeset webuml:' + ts + '-' + (i + 1) + ' dbms:' + dbKey + '\n-- ' + it.label + '\n' + it.up.join('\n') + '\n'
      var rb = it.down.filter(function (s) {
        return s
      })
      if (rb.length) text += rb.map(function (s) { return s.split('\n').map(function (l) { return '--rollback ' + l }).join('\n') }).join('\n') + '\n'
      else text += '--rollback empty\n'
    })
    filename = 'changelog-' + ts + '.sql'
  } else if (format === 'flyway') {
    fmtLabel = 'Flyway'
    text = '-- ' + head + '\n-- Flyway の versioned migration。ファイル名の版(V' + ts + ')は、既存の版より大きいことを確認してください\n'
    items.forEach(function (it) {
      text += '\n-- ' + it.label + '\n' + it.up.join('\n') + '\n'
    })
    filename = 'V' + ts + '__schema_update.sql'
  } else {
    fmtLabel = 'SQL'
    text = '-- ' + head + '\n'
    items.forEach(function (it) {
      text += '\n-- ' + it.label + '\n' + it.up.join('\n') + '\n'
    })
    filename = (input.project.name || 'schema') + '_update_' + dbKey + '.sql'
  }
  return { type: 'text', title: D.label + ' / ' + fmtLabel + '(' + items.length + '件の変更)', language: 'sql', text: text, filename: filename, notes: notes }
}
