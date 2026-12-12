import type { TidyMenu, TidyOptions } from './tidy'
import type { ComponentType, MutableRefObject } from 'react'
import type { Viewport } from '@xyflow/react'
import type { Diagram, DiagramGroup, DiagramLink, DiagramType, DisplayMode, Project } from '../types'

export type Commit = (fn: (p: Project) => Project, key?: string) => void

// View preferences owned by the shell; boards read them.
export interface Prefs {
  display: DisplayMode
  // ER: mark NOT NULL columns with an NN badge.
  showNotNull: boolean
  copyMode: boolean
  fingerPan: boolean
  // Drag draws a selection box instead of panning (for touch / pen, which have no Shift key).
  selectMode: boolean
}

// Actions a board offers to the shell's tool bubble (set by the board while it is mounted).
export interface BoardHandle {
  place?: (entityId: string) => void
  create?: (kind: 'table' | 'view', name: string) => void
  openPicker?: () => void
  // Alt+Enter: the panel of what can be added new (what a double click on an empty spot shows).
  openAdd?: () => void
  // F8: a memo about the chosen thing, or in the middle of the stage when nothing is chosen.
  addMemo?: () => void
  // X / Shift+X: takes the chosen ones off the diagram, or (`purge`) out of the project for good. Returns false when nothing is chosen.
  removeChosen?: (purge: boolean) => boolean
  // Lets go of the chosen box (a part of it, such as a class's member, is chosen instead).
  deselect?: () => void
  // The view: + and - zoom, = fits the whole diagram to the screen.
  zoomIn?: () => void
  zoomOut?: () => void
  fit?: () => void
  // Chooses a box (and gives it the focus, as a click does).
  select?: (id: string) => void
  // A kind's own tool (the mind map's finder): opens it.
  openTool?: () => void
  // Puts the boxes in order (ER and use case diagrams), the way the tidy panel says; `tidyMenu`: what that panel offers (none: the button tidies at once).
  tidy?: (o?: TidyOptions) => void
  tidyMenu?: TidyMenu
}

export interface BoardProps<D extends Diagram = Diagram> {
  project: Project
  diagram: D
  commit: Commit
  live: (fn: (p: Project) => Project) => void
  checkpoint: () => void
  prefs: Prefs
  viewports: MutableRefObject<Record<string, Viewport>>
  apiRef: MutableRefObject<BoardHandle | null>
  // Shows another diagram of the project (to follow a link).
  openDiagram: (id: string) => void
}

export interface ExportFormat {
  id: string
  label: string
  title: string
  ext: string
  // ER output can use logical or physical names.
  usesNameMode?: boolean
  generate: (project: Project, diagram: any, mode: DisplayMode) => string
}

export interface ToolsSectionProps {
  project: Project
  diagram: Diagram
  prefs: Prefs
  setDisplay: (m: DisplayMode) => void
  toggleCopyMode: () => void
  apiRef: MutableRefObject<BoardHandle | null>
  close: () => void
}

// A plugin action offered for the open diagram (target `diagram`).
export interface HeaderPluginButton {
  key: string
  label: string
  icon?: string
  onClick: () => void
}

export interface HeaderToolsProps {
  project: Project
  diagram: Diagram
  commit: Commit
  prefs: Prefs
  plugins: HeaderPluginButton[]
  setDisplay: (m: DisplayMode) => void
  setShowNotNull: (on: boolean) => void
  apiRef: MutableRefObject<BoardHandle | null>
}

// The data side of a diagram kind (no React): what reading and writing project files needs.
export interface DiagramModel<D extends Diagram = Diagram> {
  type: DiagramType
  group: DiagramGroup
  label: string
  description: string
  // SVG path data (24x24 viewBox) for tabs, menus and lists.
  icon: string
  create: (name: string) => D
  // Fills in what a stored diagram of this kind lacks (older files).
  normalize: (raw: Record<string, any>, base: { id: string; name: string }) => D
  // Makes whole the project-wide data this kind owns (tables, actors…) when a file is opened.
  normalizeProject?: (p: Project) => Project
  summarize(d: D): string
  // Text formats of the export panel (images and PDF are common to every kind).
  exports: ExportFormat[]
  // Links to other diagrams (see ./links.ts): the ones it has, and the diagram without those that are not alive any more.
  links?(d: D): DiagramLink[]
  dropLinks?(d: D, alive: (l: DiagramLink) => boolean): D
  // The kind of an object of the diagram by its id ("画面", "クラス"...), for classifying what is made from it (tasks); empty when not known.
  objectKind?(d: D, id: string): string
  // The elements other diagrams can point to.
  elements?(d: D): { id: string; name: string }[]
  // A text that can be edited by hand beside the diagram (the code pane): the export it is the text of, and how an edited text changes the diagram.
  code?: {
    exportId: string
    apply(d: D, text: string): { diagram: D; problems: CodeProblem[]; changed: boolean }
  }
}

// Something wrong in an edited text, by the position (character offsets) it is at.
export interface CodeProblem {
  severity: 'error' | 'warning'
  message: string
  from: number
  to: number
}

// Everything the shell needs to know about one diagram kind: its model plus its screens.
export interface DiagramKind extends DiagramModel<any> {
  // Offers the plugin actions for target "diagram" (they work on the tables of the open diagram).
  tablePlugins?: boolean
  Board: ComponentType<BoardProps<any>>
  // Extra controls shown in the tool bubble while a diagram of this kind is open.
  ToolsSection?: ComponentType<ToolsSectionProps>
  // Controls shown in the header bar (next to the system icons) while a diagram of this kind is open.
  HeaderTools?: ComponentType<HeaderToolsProps>
}
