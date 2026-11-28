import type { Project } from './types'
import { pruneDocs } from './docs/docs'
import { DIAGRAM_DOC } from './docs/normalize'
import { pruneStyles } from './style/styles'

// The colours and the Markdown of objects that were removed are dropped with them (they would otherwise stay in the file for good).
// Every id anywhere in the project counts as alive (a class or table is shared by several diagrams), and so does a key made of ids
// (`note:<id>`, `<message>:<participant>` ...) when any of its parts is one: what is dropped surely has nothing left to belong to.

function collectIds(v: unknown, out: Set<string>) {
  if (Array.isArray(v)) {
    for (const x of v) {
      if (typeof x === 'string') out.add(x)
      else collectIds(x, out)
    }
  } else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      if (k === 'docs' || k === 'styles') continue
      if (typeof x === 'string') {
        if (k === 'id' || k.endsWith('Id')) out.add(x)
      } else collectIds(x, out)
    }
  }
}

export function pruneOrphans(p: Project): Project {
  if (!p.diagrams.some((d) => d.styles || d.docs)) return p
  const ids = new Set<string>([DIAGRAM_DOC])
  collectIds(p, ids)
  const diagrams = p.diagrams.map((d) => {
    if (!d.styles && !d.docs) return d
    const keys = [...Object.keys(d.styles ?? {}), ...Object.keys(d.docs ?? {})]
    const dead = keys.filter((k) => !ids.has(k) && !k.split(':').some((part) => ids.has(part)))
    if (!dead.length) return d
    const live = new Set(keys.filter((k) => !dead.includes(k)))
    const styles = pruneStyles(d.styles, live)
    const docs = pruneDocs(d.docs, live)
    const { styles: _s, docs: _d, ...rest } = d
    return { ...rest, ...(styles && Object.keys(styles).length ? { styles } : {}), ...(docs && Object.keys(docs).length ? { docs } : {}) } as typeof d
  })
  return diagrams.some((d, i) => d !== p.diagrams[i]) ? { ...p, diagrams } : p
}
