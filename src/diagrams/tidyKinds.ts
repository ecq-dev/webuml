import { BOX_CONFIGS } from '../ai/box'
import type { Diagram, Project } from '../types'
import { boxKit, tidyActivity, tidyBox, tidyClass, tidyComponent, tidyDeployment, tidyEr, tidyMindmap, tidyState, tidyUc, type TidyMenu, type TidyOptions } from './tidy'

// The one list of the kinds whose boxes can be put in order, and how: the header shows the tidy button for these, the boards run them
// (with the sizes the screen measured) and so does the AI's tidy_diagram. A new kind is tidied by adding it here.

export type Sizes = Map<string, { w: number; h: number }>
export interface Tidier {
  run: (p: Project, d: any, o?: TidyOptions, sizes?: Sizes) => Diagram
  // What the button's panel offers (none: the button tidies at once).
  menu?: TidyMenu
  // How many boxes were put in order (the AI is told).
  count: (d: any) => number
}

export const TIDIERS: Record<string, Tidier> = {
  er: { run: (p, d, o, s) => tidyEr(p, d, s, o), menu: { key: 'er', dir: 'LR' }, count: (d) => d.placements.length },
  usecase: { run: (p, d, o, s) => tidyUc(p, d, s, o), menu: { key: 'usecase', dir: 'LR', dirs: ['LR', 'TB'] }, count: (d) => d.ucPlacements.length },
  class: { run: (_p, d, o, s) => tidyClass(d, o, s), menu: { key: 'class', dir: 'TB' }, count: (d) => d.classes.length },
  state: { run: (_p, d, o, s) => tidyState(d, o, s), menu: { key: 'state', dir: 'TB' }, count: (d) => d.states.length },
  deployment: { run: (_p, d, o) => tidyDeployment(d, undefined, o), menu: { key: 'deployment', dir: 'LR' }, count: (d) => d.nodes.length },
  component: { run: (_p, d, o) => tidyComponent(d, undefined, o), menu: { key: 'component', dir: 'LR' }, count: (d) => d.components.length },
  mindmap: { run: (_p, d, o) => tidyMindmap(d, o), menu: { key: 'mindmap', sides: true }, count: (d) => d.topics.length },
  activity: { run: (_p, d) => tidyActivity(d), count: (d) => d.nodes.length },
  ...Object.fromEntries(
    BOX_CONFIGS.map((c): [string, Tidier] => [c.type, { run: (_p, d, o) => tidyBox(c, d, undefined, o), menu: { key: c.type, dir: boxKit(c, c.type).dir ?? 'LR' }, count: (d) => d.nodes.length }]),
  ),
}

export const tidierOf = (type: string): Tidier | undefined => TIDIERS[type]
