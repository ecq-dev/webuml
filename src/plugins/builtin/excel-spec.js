// Excel table specification (テーブル定義書) generator. Runs in the plugin sandbox: plain JavaScript, no libraries.
// Writes an .xlsx file by hand (a ZIP of XML parts, stored without compression) and returns it as base64.

// ---------- ZIP (store) ----------
var CRC_TABLE = (function () {
  var t = []
  for (var n = 0; n < 256; n++) {
    var c = n
    for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
function crc32(bytes) {
  var c = 0xffffffff
  for (var i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function u16(n) {
  return [n & 255, (n >>> 8) & 255]
}
function u32(n) {
  return [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]
}
function zip(files) {
  var enc = new TextEncoder()
  var out = []
  var central = []
  var offset = 0
  files.forEach(function (f) {
    var name = enc.encode(f.name)
    var data = enc.encode(f.text)
    var crc = crc32(data)
    // 0x0800: names are UTF-8. Version 20, method 0 (stored), fixed DOS time/date.
    var local = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0))
    out.push(new Uint8Array(local), name, data)
    central.push(new Uint8Array([].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0x21), u32(crc), u32(data.length), u32(data.length), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset))), name)
    offset += local.length + name.length + data.length
  })
  var size = 0
  central.forEach(function (c) {
    size += c.length
  })
  var end = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(size), u32(offset), u16(0)))
  var parts = out.concat(central, [end])
  var total = 0
  parts.forEach(function (p) {
    total += p.length
  })
  var all = new Uint8Array(total)
  var at = 0
  parts.forEach(function (p) {
    all.set(p, at)
    at += p.length
  })
  return all
}
function base64(bytes) {
  var s = ''
  for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

// ---------- worksheet XML ----------
function esc(s) {
  return String(s)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}
function colName(i) {
  var s = ''
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s
  return s
}
// Styles (see STYLES): 0 plain, 1 header, 2 body, 3 label, 4 title, 5 section.
var S = { plain: 0, header: 1, body: 2, label: 3, title: 4, section: 5 }
function cell(v, style, ref) {
  if (v === '' || v === null || v === undefined) return style ? '<c r="' + ref + '" s="' + style + '"/>' : ''
  if (typeof v === 'number') return '<c r="' + ref + '" s="' + style + '"><v>' + v + '</v></c>'
  return '<c r="' + ref + '" s="' + style + '" t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>'
}
// rows: array of arrays of [value, style] or plain values (style body). links: [{ref, location}].
function sheet(rows, widths, links) {
  var xml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>'
  widths.forEach(function (w, i) {
    xml += '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'
  })
  xml += '</cols><sheetData>'
  rows.forEach(function (row, r) {
    xml += '<row r="' + (r + 1) + '">'
    row.forEach(function (c, i) {
      var v = Array.isArray(c) ? c[0] : c
      var st = Array.isArray(c) ? c[1] : S.body
      xml += cell(v, st, colName(i) + (r + 1))
    })
    xml += '</row>'
  })
  xml += '</sheetData>'
  if (links && links.length) {
    xml += '<hyperlinks>'
    links.forEach(function (l) {
      xml += '<hyperlink ref="' + l.ref + '" location="' + esc(l.location) + '" display="' + esc(l.display) + '"/>'
    })
    xml += '</hyperlinks>'
  }
  return xml + '</worksheet>'
}

var STYLES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<fonts count="4"><font><sz val="11"/><name val="Meiryo UI"/></font><font><b/><sz val="11"/><name val="Meiryo UI"/></font><font><b/><sz val="14"/><name val="Meiryo UI"/></font><font><u/><sz val="11"/><color rgb="FF0563C1"/><name val="Meiryo UI"/></font></fonts>' +
  '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9E2F3"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/></patternFill></fill></fills>' +
  '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FF999999"/></left><right style="thin"><color rgb="FF999999"/></right><top style="thin"><color rgb="FF999999"/></top><bottom style="thin"><color rgb="FF999999"/></bottom><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="7">' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>' +
  '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
  '<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>' +
  '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
  '<xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf>' +
  '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
S.link = 6

// ---------- content ----------
function mark(b) {
  return b ? '○' : ''
}
function typeOf(c) {
  return c.length ? c.type + '(' + c.length + ')' : c.type
}
function cap(s) {
  return s ? s : ''
}

function sheetName(e, used) {
  var base = String(e.physicalName || e.logicalName || 'table').replace(/[\\/?*\[\]:]/g, '_').replace(/^'+|'+$/g, '').slice(0, 31) || 'table'
  var n = base
  for (var i = 2; used[n.toLowerCase()] || n.toLowerCase() === 'history'; i++) n = base.slice(0, 31 - String(i).length - 1) + '_' + i
  used[n.toLowerCase()] = true
  return n
}

function colLabel(c) {
  return c.physicalName || c.logicalName
}

function tableSheet(e) {
  var rows = []
  rows.push([['テーブル定義書', S.title]])
  rows.push([])
  rows.push([['論理名', S.label], e.logicalName, ['物理名', S.label], e.physicalName])
  rows.push([['スキーマ', S.label], e.schema, ['種類', S.label], e.kind === 'view' ? 'VIEW' : 'TABLE'])
  rows.push([['コメント', S.label], e.comment])
  rows.push([])
  rows.push(['No', '論理名', '物理名', 'データ型', 'PK', 'FK', 'NOT NULL', 'UNIQUE', '自動採番', 'デフォルト', 'CHECK', '備考'].map(function (h) {
    return [h, S.header]
  }))
  e.columns.forEach(function (c, i) {
    rows.push([i + 1, c.logicalName, c.physicalName, typeOf(c), mark(c.pk), mark(c.fk), mark(c.notNull || c.pk), mark(c.unique), mark(c.identity), c.default, c.check, c.comment])
  })
  if (e.foreignKeys && e.foreignKeys.length) {
    rows.push([])
    rows.push([['外部キー', S.section]])
    rows.push(['制約名', 'カラム', '参照先テーブル', '参照先カラム', 'ON DELETE', 'ON UPDATE', '識別'].map(function (h) {
      return [h, S.header]
    }))
    e.foreignKeys.forEach(function (k) {
      rows.push([k.name, k.columns.join(', '), (k.ref.schema ? k.ref.schema + '.' : '') + k.ref.table, k.ref.columns.join(', '), k.onDelete, k.onUpdate, k.identifying ? '識別' : '非識別'])
    })
  }
  // Everything that is backed by an index: the primary key, single-column UNIQUE, and the table's own indexes.
  var ixRows = []
  var tn = e.physicalName || e.logicalName
  var pk = e.columns.filter(function (c) {
    return c.pk
  })
  if (pk.length) {
    ixRows.push([tn + '_pkey', '主キー', pk.map(colLabel).join(', ')])
  }
  e.columns.forEach(function (c) {
    if (c.unique && !c.pk) ixRows.push([tn + '_' + c.physicalName + '_key', 'UNIQUE', colLabel(c)])
  })
  ;(e.indexes || []).forEach(function (x) {
    ixRows.push([x.name || tn + '_' + x.columns.join('_') + (x.unique ? '_key' : '_idx'), x.unique ? 'UNIQUE' : '通常', x.columns.join(', ')])
  })
  if (ixRows.length) {
    rows.push([])
    rows.push([['インデックス', S.section]])
    rows.push(['名前', '種類', 'カラム'].map(function (h) {
      return [h, S.header]
    }))
    ixRows.forEach(function (r) {
      rows.push(r)
    })
  }
  return sheet(rows, [6, 24, 24, 20, 6, 6, 10, 9, 10, 18, 22, 36], [])
}

function run(input) {
  var tables = input.entities
  var seqs = input.sequences || []
  if (!tables.length && !seqs.length) throw new Error('テーブルもシーケンスもありません')
  var used = { 'テーブル一覧': true, 'シーケンス': true }
  var names = tables.map(function (e) {
    return sheetName(e, used)
  })
  var listRows = [[['テーブル一覧', S.title]], [], ['No', '論理名', '物理名', '種類', 'スキーマ', 'カラム数', 'コメント'].map(function (h) {
    return [h, S.header]
  })]
  var links = []
  tables.forEach(function (e, i) {
    listRows.push([i + 1, e.logicalName, [e.physicalName || e.logicalName, S.link], e.kind === 'view' ? 'VIEW' : 'TABLE', e.schema, e.columns.length, e.comment])
    links.push({ ref: 'C' + (listRows.length), location: "'" + names[i].replace(/'/g, "''") + "'!A1", display: e.physicalName || e.logicalName })
  })
  var sheets = tables.length ? [{ name: 'テーブル一覧', xml: sheet(listRows, [6, 26, 28, 9, 12, 10, 44], links) }] : []
  tables.forEach(function (e, i) {
    sheets.push({ name: names[i], xml: tableSheet(e) })
  })
  if (seqs.length) {
    var seqRows = [[['シーケンス一覧', S.title]], [], ['No', 'スキーマ', '名前', '型', '開始値', '増分', '最小値', '最大値', 'キャッシュ', 'CYCLE', '所有カラム', 'コメント'].map(function (h) {
      return [h, S.header]
    })]
    seqs.forEach(function (x, i) {
      seqRows.push([i + 1, x.schema, x.name, x.type, x.start, x.increment, x.min, x.max, x.cache, x.cycle ? 'あり' : '', x.ownedBy ? x.ownedBy.table + '.' + x.ownedBy.column : '', x.comment])
    })
    sheets.push({ name: 'シーケンス', xml: sheet(seqRows, [6, 12, 28, 10, 10, 8, 10, 22, 10, 8, 28, 36], []) })
  }

  var files = [
    {
      name: '[Content_Types].xml',
      text:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
        sheets
          .map(function (s, i) {
            return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
          })
          .join('') +
        '</Types>',
    },
    {
      name: '_rels/.rels',
      text: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    },
    {
      name: 'xl/workbook.xml',
      text:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        sheets
          .map(function (s, i) {
            return '<sheet name="' + esc(s.name) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'
          })
          .join('') +
        '</sheets></workbook>',
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      text:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        sheets
          .map(function (s, i) {
            return '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'
          })
          .join('') +
        '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    },
    { name: 'xl/styles.xml', text: STYLES },
  ]
  sheets.forEach(function (s, i) {
    files.push({ name: 'xl/worksheets/sheet' + (i + 1) + '.xml', text: s.xml })
  })

  // Named after what was asked for: the selected table, the open diagram, or the project.
  var label =
    input.target === 'entity'
      ? tables.length === 0
        ? seqs[0].name || 'sequence'
        : tables.length === 1
          ? tables[0].physicalName || tables[0].logicalName || 'table'
          : tables.length + 'テーブル'
      : input.target === 'diagram' && input.diagram
        ? input.diagram.name
        : input.project.name || 'project'
  return {
    type: 'file',
    filename: label.replace(/[\\/:*?"<>|]/g, '_') + '_テーブル定義書.xlsx',
    mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    base64: base64(zip(files)),
    summary: tables.length + '個のテーブル' + (seqs.length ? '、' + seqs.length + '個のシーケンス' : '') + '(シート ' + sheets.length + ' 枚)',
  }
}
