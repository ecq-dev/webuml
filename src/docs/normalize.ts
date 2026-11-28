// Kept apart from docs.ts so that the project file reader needs nothing else.

// The id under which a diagram's own text is kept in `docs` (a click on the empty board chooses it).
export const DIAGRAM_DOC = '@diagram'

// Reads stored docs: only non-empty text under an id.
export function normalizeDocs(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {}
  if (raw && typeof raw === 'object') for (const [id, md] of Object.entries(raw)) if (typeof md === 'string' && md.trim()) out[id] = md
  return out
}
