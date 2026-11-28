import { tr } from '../../i18n'

// A reader for the SysML v2 textual notation: the words and the statements of a text. What a statement means for each diagram is read in ./read.ts.
// It reads the subset ./text.ts writes: statements end with `;` or hold a `{ ... }` body, `doc /* ... */` stands alone, `// ...` is a note.

export interface Tok {
  // id: a plain word, name: a 'quoted name', block: a /* comment */, sym: a symbol, num: a number
  t: 'id' | 'name' | 'sym' | 'block' | 'num' | 'line'
  v: string
  s: number
  e: number
}

export interface Problem {
  severity: 'error' | 'warning'
  message: string
  from: number
  to: number
}

export interface Stmt {
  head: Tok[]
  body?: Stmt[]
  // The `// ...` line just before it.
  note: string
  s: number
  e: number
}

export function tokenize(src: string, problems: Problem[]): Tok[] {
  const out: Tok[] = []
  let i = 0
  while (i < src.length) {
    const c = src[i]
    if (/\s/.test(c)) {
      i++
    } else if (c === '/' && src[i + 1] === '/') {
      const s = i
      while (i < src.length && src[i] !== '\n') i++
      out.push({ t: 'line', v: src.slice(s + 2, i).trim(), s, e: i })
    } else if (c === '/' && src[i + 1] === '*') {
      const s = i
      const end = src.indexOf('*/', i + 2)
      if (end < 0) {
        problems.push({ severity: 'error', message: tr('コメントが閉じていません'), from: s, to: src.length })
        i = src.length
      } else {
        i = end + 2
        out.push({ t: 'block', v: src.slice(s + 2, end).replace(/^\*+/, '').trim(), s, e: i })
      }
    } else if (c === "'" || c === '"') {
      const s = i
      let v = ''
      i++
      while (i < src.length && src[i] !== c) {
        if (src[i] === '\\' && i + 1 < src.length) i++
        v += src[i++]
      }
      if (i >= src.length) problems.push({ severity: 'error', message: tr('引用符が閉じていません'), from: s, to: src.length })
      i++
      out.push({ t: 'name', v, s, e: Math.min(i, src.length) })
    } else if (/[A-Za-z_]/.test(c)) {
      const s = i
      while (i < src.length && /[A-Za-z0-9_]/.test(src[i])) i++
      out.push({ t: 'id', v: src.slice(s, i), s, e: i })
    } else if (/[0-9]/.test(c)) {
      const s = i
      while (i < src.length && /[0-9.]/.test(src[i]) && !(src[i] === '.' && src[i + 1] === '.')) i++
      out.push({ t: 'num', v: src.slice(s, i), s, e: i })
    } else {
      const two = src.slice(i, i + 2)
      const v = two === '::' || two === ':>' || two === '..' ? two : c
      out.push({ t: 'sym', v, s: i, e: i + v.length })
      i += v.length
    }
  }
  return out
}

// The statements of a text, nested as written.
export function parseStatements(src: string): { stmts: Stmt[]; problems: Problem[] } {
  const problems: Problem[] = []
  const toks = tokenize(src, problems)
  let i = 0
  const block = (nested: boolean): Stmt[] => {
    const out: Stmt[] = []
    let note = ''
    while (i < toks.length) {
      const tok = toks[i]
      if (tok.t === 'sym' && tok.v === '}') {
        i++
        if (nested) return out
        problems.push({ severity: 'error', message: tr('対応する { がありません'), from: tok.s, to: tok.e })
        continue
      }
      if (tok.t === 'line') {
        note = tok.v
        i++
        continue
      }
      const head: Tok[] = []
      let body: Stmt[] | undefined
      let end = tok.e
      while (i < toks.length) {
        const t = toks[i]
        if (t.t === 'line') {
          i++
          continue
        }
        if (t.t === 'sym' && t.v === ';') {
          end = t.e
          i++
          break
        }
        if (t.t === 'sym' && t.v === '{') {
          i++
          body = block(true)
          end = toks[i - 1]?.e ?? end
          break
        }
        if (t.t === 'sym' && t.v === '}') {
          problems.push({ severity: 'error', message: tr('文の終わりに ; がありません'), from: head[0]?.s ?? t.s, to: t.s })
          break
        }
        head.push(t)
        end = t.e
        i++
        // `doc /* ... */` needs no `;`.
        if (head.length === 2 && head[0].t === 'id' && head[0].v === 'doc' && t.t === 'block') break
      }
      if (head.length || body) out.push({ head, body, note, s: head[0]?.s ?? tok.s, e: end })
      note = ''
    }
    if (nested) problems.push({ severity: 'error', message: tr('{ が閉じていません'), from: src.length, to: src.length })
    return out
  }
  const stmts = block(false)
  return { stmts, problems }
}

// The words of a statement's head, read from the left.
export class Head {
  i = 0
  readonly toks: Tok[]
  readonly src: string
  constructor(toks: Tok[], src: string) {
    this.toks = toks
    this.src = src
  }
  get done() {
    return this.i >= this.toks.length
  }
  peek() {
    return this.toks[this.i]
  }
  isId(v: string) {
    const t = this.toks[this.i]
    return t?.t === 'id' && t.v === v
  }
  isSym(v: string) {
    const t = this.toks[this.i]
    return t?.t === 'sym' && t.v === v
  }
  takeId(v: string) {
    if (!this.isId(v)) return false
    this.i++
    return true
  }
  takeSym(v: string) {
    if (!this.isSym(v)) return false
    this.i++
    return true
  }
  // A name: a plain word or a quoted one.
  name(): string | undefined {
    const t = this.toks[this.i]
    if (t && (t.t === 'id' || t.t === 'name' || t.t === 'num')) {
      this.i++
      return t.v
    }
    return undefined
  }
  // `a::b::c` or `a.b.c`: the names of the way, from the top.
  path(): string[] {
    const out: string[] = []
    for (let n = this.name(); n !== undefined; n = this.takeSym('::') || this.takeSym('.') ? this.name() : undefined) out.push(n)
    return out
  }
  // The text between the current word and the end of the head, or up to a word (`then`, `do`, ...).
  rawUntil(stop: (t: Tok) => boolean): string {
    const from = this.toks[this.i]
    let last = from
    while (this.i < this.toks.length && !stop(this.toks[this.i])) last = this.toks[this.i++]
    if (!from || !last || last.e <= from.s) return ''
    const t = this.src.slice(from.s, last.e).trim()
    return from === last && from.t === 'name' ? from.v : t
  }
  // `[1..2]`: what is between the brackets.
  multiplicity(): string {
    if (!this.takeSym('[')) return ''
    const from = this.toks[this.i]
    let last = from
    while (this.i < this.toks.length && !this.isSym(']')) last = this.toks[this.i++]
    this.takeSym(']')
    return from && last && from !== undefined && !(from.t === 'sym' && from.v === ']') ? this.src.slice(from.s, last.e) : ''
  }
}
