// Helpers for the text exports (PlantUML, Markdown) of every diagram kind.

// An identifier PlantUML accepts, unique within `used`.
export function slug(raw: string, used: Set<string>) {
  let base =
    raw
      .trim()
      .replace(/[^A-Za-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'entity'
  if (/^\d/.test(base)) base = `e_${base}`
  let alias = base
  for (let i = 2; used.has(alias); i++) alias = `${base}_${i}`
  used.add(alias)
  return alias
}

export const oneLine = (s: string) => s.replace(/\s*\n\s*/g, ' ').trim()
