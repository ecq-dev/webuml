// ER diagram as PlantUML / Mermaid code. Runs in the plugin sandbox: plain JavaScript, no access to the app.
var END = {
  plantuml: { one: ['||', '||'], 'zero-one': ['|o', 'o|'], 'one-many': ['}|', '|{'], many: ['}o', 'o{'] },
  mermaid: { one: ['||', '||'], 'zero-one': ['|o', 'o|'], 'one-many': ['}|', '|{'], many: ['}o', 'o{'] },
}
var CARD = { '1-1': ['one', 'one'], '1-n': ['one', 'many'], 'n-1': ['many', 'one'], 'n-n': ['many', 'many'] }

function oneLine(s) {
  return String(s || '').replace(/\s*\n\s*/g, ' ').trim()
}
function slug(raw, used, fallback) {
  var base = String(raw || '').trim().replace(/[^A-Za-z0-9_]+/g, '_').replace(/^_+|_+$/g, '') || fallback
  if (/^\d/.test(base)) base = 'e_' + base
  var alias = base
  for (var i = 2; used[alias]; i++) alias = base + '_' + i
  used[alias] = true
  return alias
}
function title(logical, physical, mode) {
  if (mode === 'physical') return physical || logical
  if (mode === 'logical') return logical || physical
  var main = logical || physical
  return logical && physical ? main + ' (' + physical + ')' : main
}
function typeOf(c) {
  return c.length ? c.type + '(' + c.length + ')' : c.type
}
function ends(r) {
  var c = CARD[r.type] || ['one', 'many']
  return [r.fromKind || c[0], r.toKind || c[1]]
}
// A foreign key that is not part of the child's primary key is drawn dotted, as on the board.
function dotted(r, byId) {
  var child = byId[r.to.id]
  var fk = child && (child.foreignKeys || []).filter(function (k) { return k.ref.table === r.from.physicalName })[0]
  return !!fk && !fk.identifying
}

function plantuml(entities, relations, mode, byId) {
  var used = {}, alias = {}
  entities.forEach(function (e) { alias[e.id] = slug(e.physicalName || e.logicalName, used, 'entity') })
  var out = ['@startuml', 'hide circle', 'skinparam linetype ortho', '']
  entities.forEach(function (e) {
    var a = alias[e.id]
    var st = e.kind === 'view' ? ' <<view>>' : ''
    out.push('entity "' + oneLine(title(e.logicalName, e.physicalName, mode)).replace(/"/g, '\\"') + '" as ' + a + st + ' {')
    var field = function (c) {
      return (c.notNull || c.pk ? '*' : '') + oneLine(title(c.logicalName, c.physicalName, mode)) + ' : ' + oneLine(typeOf(c)) + (c.fk ? ' <<FK>>' : '')
    }
    var pks = e.columns.filter(function (c) { return c.pk })
    var rest = e.columns.filter(function (c) { return !c.pk })
    pks.forEach(function (c) { out.push('  ' + field(c)) })
    if (pks.length && rest.length) out.push('  --')
    rest.forEach(function (c) { out.push('  ' + field(c)) })
    out.push('}')
    if ((e.comment || '').trim()) {
      out.push('note bottom of ' + a)
      e.comment.trim().split('\n').forEach(function (l) { out.push('  ' + l) })
      out.push('end note')
    }
    out.push('')
  })
  relations.forEach(function (r) {
    var k = ends(r), l = oneLine(r.label)
    out.push(alias[r.from.id] + ' ' + END.plantuml[k[0]][0] + (dotted(r, byId) ? '..' : '--') + END.plantuml[k[1]][1] + ' ' + alias[r.to.id] + (l ? ' : ' + l : ''))
  })
  out.push('@enduml')
  return out.join('\n')
}

function mermaid(entities, relations, mode, byId) {
  var q = function (s) { return oneLine(s).replace(/"/g, "'") }
  var used = {}, alias = {}
  entities.forEach(function (e) { alias[e.id] = slug(e.physicalName || e.logicalName, used, 'entity') })
  var out = ['erDiagram']
  entities.forEach(function (e) {
    out.push('  ' + alias[e.id] + '["' + q(title(e.logicalName, e.physicalName, mode)) + (e.kind === 'view' ? ' (view)' : '') + '"] {')
    var names = {}
    e.columns.forEach(function (c) {
      var keys = []
      if (c.pk) keys.push('PK')
      if (c.fk) keys.push('FK')
      if (c.unique) keys.push('UK')
      var t = (c.type || 'TYPE').trim().replace(/[^A-Za-z0-9_\-()\[\]]+/g, '_') + (c.length ? '(' + c.length.replace(/[, ]+/g, '_') + ')' : '')
      if (!/^[A-Za-z]/.test(t)) t = 'T_' + t
      var notes = []
      if (c.logicalName && mode !== 'physical' && c.logicalName !== c.physicalName) notes.push(c.logicalName)
      if (c.comment) notes.push(c.comment)
      out.push('    ' + t + ' ' + slug(c.physicalName || c.logicalName, names, 'col') + (keys.length ? ' ' + keys.join(', ') : '') + (notes.length ? ' "' + q(notes.join(' / ')) + '"' : ''))
    })
    out.push('  }')
  })
  relations.forEach(function (r) {
    var k = ends(r)
    out.push('  ' + alias[r.from.id] + ' ' + END.mermaid[k[0]][0] + (dotted(r, byId) ? '..' : '--') + END.mermaid[k[1]][1] + ' ' + alias[r.to.id] + ' : "' + q(r.label) + '"')
  })
  return out.join('\n')
}

function run(input) {
  var o = input.options || {}
  // The table bubble has one action per format (it takes no choices); the diagram action asks.
  var format = (o.format || '') === 'mermaid' || input.action === 'code-mermaid' ? 'mermaid' : 'plantuml'
  var mode = o.names === 'logical' || o.names === 'physical' ? o.names : 'both'
  var entities = input.entities
  if (!entities.length) throw new Error('テーブルがありません')
  var byId = {}
  entities.forEach(function (e) { byId[e.id] = e })
  // Each line is listed by both of its tables; keep it once, and only when both ends are in the set.
  var seen = {}, relations = []
  entities.forEach(function (e) {
    e.relations.forEach(function (r) {
      if (seen[r.id] || !byId[r.from.id] || !byId[r.to.id]) return
      seen[r.id] = true
      relations.push(r)
    })
  })
  var base = input.diagram ? input.diagram.name : input.project.name
  return {
    type: 'text',
    title: format === 'mermaid' ? 'Mermaid' : 'PlantUML',
    language: format === 'mermaid' ? 'mermaid' : 'plantuml',
    filename: base + (format === 'mermaid' ? '.mmd' : '.puml'),
    text: (format === 'mermaid' ? mermaid : plantuml)(entities, relations, mode, byId),
  }
}
