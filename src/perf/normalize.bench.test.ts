import { describe, expect, it } from 'vitest'
import { bigProject } from './bigProject'
import { syncKeys } from '../diagrams/er/model'
import { stamp } from '../stamps'
import { pruneOrphans } from '../prune'
import { propagateClasses } from '../diagrams/class/shared'
import { splitDocs } from '../docs/split'
import type { ClassDiagram, Project } from '../types'

// Run with `PERF=1 npx vitest run src/perf`: prints how long what runs on every edit takes on a large project. No limits; it is for comparing before and after.
const run = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.PERF ? describe : describe.skip

const time = (label: string, fn: () => unknown, n = 5) => {
  fn()
  const t = performance.now()
  for (let i = 0; i < n; i++) fn()
  const ms = (performance.now() - t) / n
  console.log(`[perf] ${label.padEnd(34)} ${ms.toFixed(1)} ms`)
  return ms
}

const SIZES = { 'large (500 tables, 300 classes)': {}, 'huge (2000 tables, 1200 classes)': { tables: 2000, classes: 1200, diagrams: 30 } }

for (const [name, size] of Object.entries(SIZES))
  run(name, () => {
    const p = bigProject(size)
    // A typical edit: one class renamed (so its content changed), and one table's comment changed.
    const cd = p.diagrams.find((d) => d.type === 'class') as ClassDiagram
    const edited: Project = { ...p, diagrams: p.diagrams.map((d) => (d === cd ? { ...cd, classes: cd.classes.map((c, i) => (i ? c : { ...c, name: c.name + 'x' })) } : d)) }
    const moved: Project = { ...p, diagrams: p.diagrams.map((d) => (d === cd ? { ...cd, classes: cd.classes.map((c, i) => (i ? c : { ...c, x: c.x + 10 })) } : d)) }

    it('sizes', () => {
      console.log(`[perf] entities ${p.entities.length}, diagrams ${p.diagrams.length}, json ${(JSON.stringify(p).length / 1e6).toFixed(1)} MB`)
      expect(p.entities.length).toBeGreaterThan(0)
    })
    it('what runs on every commit', () => {
      time('syncKeys', () => syncKeys(p))
      time('stamp (class edited)', () => stamp(p, edited))
      time('stamp (class moved)', () => stamp(p, moved))
      time('pruneOrphans', () => pruneOrphans(p))
      time('propagateClasses (class edited)', () => propagateClasses(p, edited))
      time('propagateClasses (class moved)', () => propagateClasses(p, moved))
      time('whole commit, class moved', () => pruneOrphans(stamp(p, syncKeys(propagateClasses(p, moved)))))
      time('splitDocs (every save)', () => splitDocs(p))
      time('JSON.stringify (every sync)', () => JSON.stringify(p))
    })
  })
