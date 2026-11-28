import type { Project } from '../types'
import { turn, type Endpoint, type Item } from './providers'
import { DESIGN_RULES } from './prompt'
import { runTool, toolsFor } from './tools'

// One request of the person: the AI answers and calls tools until it has nothing more to do. Each tool changes the working copy of the project.
const MAX_ROUNDS = 12

export const systemPrompt = (p: Project, activeId: string | null, rules = '') =>
  [
    'You are the design assistant inside WebUML, a diagram editor. The person talks to you to design systems: you read and change the diagrams of the open project with the tools.',
    'How to work: the person describes what they want to build, in their own words. Work like a good analyst and designer:',
    '1. Talk requirements first. When the request is vague or new, ask a few focused questions (at most 3 at a time, short, with a suggested answer each) about who uses the system, what it handles, the main flows and the rules. Do not ask what you can sensibly assume: state the assumption instead.',
    '2. When there is enough to start, say in 2-4 lines what you understood, then draw it with the tools (use cases, data, structure, flows...). Do not wait for perfection; a first draft the person can react to is the goal.',
    '3. After drawing, say what you decided that the person may want to change, and ask one question to move on (e.g. "在庫は倉庫ごとに持ちますか?"). Change the diagrams as the conversation goes on, instead of starting over.',
    'Rules:',
    '- Answer in the language the person writes in (Japanese if unsure). Be brief; the diagram shows the details.',
    ...DESIGN_RULES,
    '- When the person wants an output the app does not have (a DDL variant, an ORM class, a spec document, a CSV...), propose a local plugin with propose_plugin instead of pasting code in the chat. Keep it small, and say where its button appears.',
    '- If a tool returns an error, fix the call and try again. Never invent facts about the business that the person did not say; mark them as assumptions.',
    '',
    `Open project: "${p.name}". Open diagram id: ${activeId ?? '(none)'}.`,
    'Diagrams: ' + (p.diagrams.map((d) => `${d.id} [${d.type}] ${d.name}`).join('; ') || '(none)'),
  ].join('\n') + rules

export type AgentEvent = { type: 'text'; delta: string } | { type: 'round' } | { type: 'tool'; id: string; name: string; input: Record<string, any>; output: string; isError: boolean }

export async function runAgent(o: {
  endpoint: Endpoint
  history: Item[]
  project: Project
  activeId: string | null
  // The person's own design rules (see rulesPrompt), added to the end of the system prompt.
  rules?: string
  onItems: (items: Item[]) => void
  onProject: (p: Project) => void
  onEvent: (e: AgentEvent) => void
  signal?: AbortSignal
  fetchImpl?: typeof fetch
}): Promise<{ items: Item[]; project: Project }> {
  let items = o.history
  let work = o.project
  for (let round = 0; round < MAX_ROUNDS; round++) {
    o.onEvent({ type: 'round' })
    const t = await turn(o.endpoint, systemPrompt(work, o.activeId, o.rules), items, toolsFor(), (delta) => o.onEvent({ type: 'text', delta }), o.signal, o.fetchImpl)
    items = [...items, { kind: 'assistant', text: t.text, calls: t.calls.filter((c) => c.name) }]
    o.onItems(items)
    const calls = t.calls.filter((c) => c.name)
    if (!calls.length) break
    for (const c of calls) {
      const r = c.broken ? { project: work, output: 'the arguments were cut or were not valid JSON; send a smaller call', isError: true } : runTool(work, c.name, c.input)
      work = r.project
      items = [...items, { kind: 'tool', id: c.id, name: c.name, output: r.output, isError: r.isError }]
      o.onEvent({ type: 'tool', id: c.id, name: c.name, input: c.input, output: r.output, isError: !!r.isError })
      o.onProject(work)
    }
    o.onItems(items)
  }
  return { items, project: work }
}
