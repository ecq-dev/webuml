import { HighlightStyle, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { tags } from '@lezer/highlight'
import { KEYWORDS } from '../diagrams/sysml/text'

// Colours for the SysML v2 notation: words of the notation, names in quotes, numbers and comments.
const language = StreamLanguage.define<{ comment: boolean }>({
  startState: () => ({ comment: false }),
  token(stream, state) {
    if (state.comment) {
      const end = stream.string.indexOf('*/', stream.pos)
      if (end < 0) stream.skipToEnd()
      else {
        stream.pos = end + 2
        state.comment = false
      }
      return 'comment'
    }
    if (stream.eatSpace()) return null
    if (stream.match('//')) {
      stream.skipToEnd()
      return 'comment'
    }
    if (stream.match('/*')) {
      state.comment = true
      const end = stream.string.indexOf('*/', stream.pos)
      if (end < 0) stream.skipToEnd()
      else {
        stream.pos = end + 2
        state.comment = false
      }
      return 'comment'
    }
    const q = stream.peek()
    if (q === "'" || q === '"') {
      stream.next()
      for (let c = stream.next(); c != null && c !== q; c = stream.next()) if (c === '\\') stream.next()
      return 'string'
    }
    if (stream.match(/^[0-9][0-9.]*/)) return 'number'
    if (stream.match(/^[A-Za-z_][A-Za-z0-9_]*/)) return KEYWORDS.has(stream.current()) ? 'keyword' : 'variableName'
    stream.next()
    return 'operator'
  },
})

const highlight = HighlightStyle.define([
  { tag: tags.keyword, color: 'var(--accent)', fontWeight: '600' },
  { tag: tags.string, color: 'var(--pk)' },
  { tag: tags.number, color: 'var(--pk)' },
  { tag: tags.comment, color: 'var(--dim)', fontStyle: 'italic' },
  { tag: tags.variableName, color: 'var(--ink)' },
  { tag: tags.operator, color: 'var(--dim)' },
])

export const sysmlLanguage = [language, syntaxHighlighting(highlight)]
