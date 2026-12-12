export type Cardinality = '1-1' | '1-n' | 'n-1' | 'n-n'
// What one end of a relation allows: exactly one, zero or one, one or more, zero or more.
export type EndKind = 'one' | 'zero-one' | 'one-many' | 'many'
export type DisplayMode = 'logical' | 'physical' | 'both'
export type EntityKind = 'table' | 'view' | 'sequence'

export const FILE_EXT = '.webuml'

export interface Column {
  id: string
  logicalName: string
  physicalName: string
  type: string
  length: string // digits, or "precision,scale" for DECIMAL; empty when the type takes none
  pk: boolean
  fk: boolean
  notNull: boolean
  comment: string
  // SQL expression used as the column default, written as in DDL (0, 'abc', CURRENT_TIMESTAMP); empty/absent for none.
  default?: string
  // Single-column UNIQUE constraint (several columns: use a unique index of the table).
  unique?: boolean
  // Auto-numbered (identity / serial); the database generates the value, so no default is written for it.
  identity?: boolean
  // CHECK condition as written in DDL, e.g. age >= 0.
  check?: string
}

// ON DELETE / ON UPDATE of a foreign key; '' leaves it out (the database default).
export type FkAction = '' | 'CASCADE' | 'SET NULL' | 'SET DEFAULT' | 'RESTRICT' | 'NO ACTION'
export const FK_ACTIONS: FkAction[] = ['', 'CASCADE', 'SET NULL', 'SET DEFAULT', 'RESTRICT', 'NO ACTION']

// A foreign key of one table (the child) to another (the parent); may span several columns.
// It is the source of truth: the relation lines in diagrams follow it (see syncKeys).
export interface ForeignKey {
  id: string
  // Constraint name; empty for an unnamed one.
  name: string
  // Columns of the child table (ids), in order.
  columns: string[]
  // The parent table and columns by their database names. entityId / columnIds track them across renames when known.
  ref: { entityId?: string; schema: string; table: string; columns: string[]; columnIds?: string[] }
  onDelete: FkAction
  onUpdate: FkAction
}

export interface Category {
  id: string
  name: string
  color: string
}

// Shared across every diagram in the project.
export interface Entity {
  id: string
  kind: EntityKind
  logicalName: string
  physicalName: string
  categoryId: string | null
  comment: string
  columns: Column[]
  // Database schema (e.g. "public") when imported from a dump; with physicalName it identifies the table on re-import.
  schema?: string
  foreignKeys?: ForeignKey[]
  indexes?: TableIndex[]
  // Only for kind 'sequence' (which has no columns).
  sequence?: SequenceOptions
}

export interface TableIndex {
  id: string
  // Empty: the database / DDL generator picks a name.
  name: string
  unique: boolean
  // Columns (ids), in order.
  columns: string[]
}

// How one entity appears in one diagram.
export interface Placement {
  entityId: string
  x: number
  y: number
  pkOnly?: boolean // show only PK columns, with a "…" row standing in for the rest
}

export interface Relation extends LineLook {
  id: string
  // Free text about it (optional).
  detail?: string
  from: string
  to: string
  // Coarse 1 / n per end, kept for older data; fromKind / toKind refine it when set.
  type: Cardinality
  fromKind?: EndKind
  toKind?: EndKind
  label: string
  // The foreign key (of the table at `to`) this line draws; absent for a hand-drawn logical line.
  fkId?: string
}

// A memo on any diagram, with dotted lines to the things it is about.
export interface Note {
  id: string
  x: number
  y: number
  text: string
  // Ids of the nodes or lines of its diagram that the memo's dotted lines point at; empty for a free-standing memo.
  targets: string[]
  // Text size in px; unset means the default.
  fs?: number
  // Size set by dragging the corner; unset means the default width and a height that fits the text.
  w?: number
  h?: number
  // A link to another diagram of the project (its id; '' until one is chosen) instead of a memo: one click opens it.
  link?: string
}

// Where a kind stands in the menu.
export type DiagramGroup =
  'data' | 'structure' | 'behavior' | 'interaction' | 'flow' | 'system' | 'sysml1-requirement' | 'sysml1-structure' | 'sysml-requirement' | 'sysml-structure' | 'sysml-behavior' | 'other' | 'task'

// A pointer to another diagram, or to an element in it (see diagrams/links.ts).
export interface DiagramLink {
  diagram: string
  element?: string
}

export type DiagramType = 'er' | 'usecase' | 'class' | 'activity' | 'sequence' | 'deployment' | 'state' | 'component' | 'mindmap' | BoxDiagramType | 'timing' | 'tasklist'
// How a line is drawn between its boxes: straight, a gentle curve, or right-angled (a missing value is straight).
export type LineShape = 'straight' | 'curve' | 'elbow'

// How a relation line is drawn (every kind of diagram keeps these on its lines): its shape, how far a curve is pulled,
// and where the middle of an elbow lies (set by dragging the handle of a chosen line).
export interface LineLook {
  shape?: LineShape
  curveBend?: number
  elbowBend?: number
  // Which way an elbow runs first: sideways ('h') or up and down ('v'); not set, it follows how the boxes lie.
  elbowAxis?: 'h' | 'v'
  // Points the line is drawn through (a straight one bends at each, a curve passes smoothly through them), in diagram coordinates.
  points?: { x: number; y: number }[]
}

export type UcLinkType = 'association' | 'include' | 'extend' | 'generalization'

// Shared across every use case diagram in the project.
export interface Actor {
  id: string
  // Free text about it (optional).
  detail: string
  name: string
  kind: 'person' | 'system'
}

// The use case definition (the "specification"), shared across diagrams.
export interface UseCase {
  id: string
  code: string
  name: string
  summary: string
  primaryActorId: string | null
  secondaryActorIds: string[]
  preconditions: string
  postconditions: string
  basicFlow: string
  alternativeFlows: string
  exceptionFlows: string
  relatedIds: string[]
  remarks: string
}

// Where an actor or use case appears in one diagram. The node id is `id`, or `refId` when absent: an actor may be placed
// more than once in a diagram, and the extra placements carry their own `id` (lines join node ids).
export interface UcPlacement {
  id?: string
  kind: 'actor' | 'usecase'
  refId: string
  x: number
  y: number
}

export interface UcLink extends LineLook {
  id: string
  // Free text about it (optional).
  detail: string
  from: string
  to: string
  type: UcLinkType
}

export interface Boundary {
  id: string
  // Free text about it (optional).
  detail: string
  name: string
  x: number
  y: number
  w: number
  h: number
}

// A class on a class diagram. Attributes and operations are kept as UML text, one member per line (`- id: number`, `+ save(): void`).
export type ClassKind = 'class' | 'abstract' | 'interface' | 'enum'

export interface ClassBox {
  id: string
  // Free text about it (optional).
  detail: string
  name: string
  kind: ClassKind
  // Extra stereotype shown as «text» above the name; the kind already supplies «interface» / «enumeration».
  stereotype: string
  attributes: string
  operations: string
  // The id of each member line (the non-empty lines of `attributes` / `operations`, in order): what colours and the like are kept under.
  memberIds: { attributes: string[]; operations: string[] }
  // Type parameters of a generic class (`T, U`), shown as `Name<T, U>`.
  typeParams: string
  // Shown with its name only (the members are folded away).
  fold: boolean
  x: number
  y: number
}

// A package: a frame behind the classes that belong to it (the ones whose centre lies inside).
export interface ClassPackage {
  id: string
  detail: string
  name: string
  x: number
  y: number
  w: number
  h: number
}

// `from` -> `to`. For inheritance / realization `from` is the child (the arrow head is at `to`); for aggregation / composition `from` is the whole (the diamond is at `from`).
export type ClassRelType = 'association' | 'directed' | 'inheritance' | 'realization' | 'dependency' | 'aggregation' | 'composition'

export interface ClassRelation extends LineLook {
  id: string
  // Free text about it (optional).
  detail: string
  from: string
  to: string
  type: ClassRelType
  label: string
  // Multiplicity at each end ('1', '0..*', ...).
  fromMult: string
  toMult: string
  // The role each end plays (the name of the end).
  fromRole: string
  toRole: string
  // The association class of this association ('' = none): a class drawn on a dotted line from the middle of the line.
  via: string
  // Where the line is bent, as an offset from the middle of the two classes (null = straight).
  bend: { x: number; y: number } | null
}

// A node of an activity diagram: the start / end marks, an action, a decision (also used to merge paths), a fork / join bar or an object node (a thing handed from one action to the next).
export type ActivityKind = 'start' | 'end' | 'action' | 'decision' | 'bar' | 'object'

export interface ActivityNode {
  id: string
  kind: ActivityKind
  // Text of an action; the question of a decision (optional). Start, end and bars have none.
  label: string
  // A bar lies across by default; vertical stands it up.
  vertical: boolean
  // An object node's stereotype, written in guillemets above its name (e.g. file); optional.
  stereotype: string
  // An object node's state, written in brackets under its name (optional).
  state: string
  // Free text about an action or object (shown as a tooltip and in the Markdown list).
  detail: string
  x: number
  y: number
}

// A swimlane: a vertical band that says who does the actions inside it.
export interface ActivityLane {
  id: string
  // Free text about it (optional).
  detail: string
  name: string
  x: number
  y: number
  w: number
  h: number
}

// A flow (arrow) from one node to the next; `guard` is the condition written in brackets on a branch of a decision.
export interface ActivityFlow extends LineLook {
  id: string
  // Free text about it (optional).
  detail: string
  from: string
  to: string
  guard: string
}

// A participant of a sequence diagram: a lifeline with a box (or a person) at its head. Only `x` matters; they all stand in one row.
export type ParticipantKind = 'participant' | 'actor'

export interface Participant {
  id: string
  // Free text about it (optional).
  detail: string
  kind: ParticipantKind
  name: string
  x: number
  y: number
}

// A message from one lifeline to another (or to itself). Messages run top to bottom in the order of the list.
// create / destroy: the target lifeline begins (its box comes down to the message) / ends with a cross. found / lost: the arrow comes from / goes to a black dot
// outside the diagram (`from` / `to` only tell the side).
export type MessageKind = 'sync' | 'async' | 'return' | 'create' | 'destroy' | 'found' | 'lost'

// A combined fragment: a frame around the messages from `start` to `end` (message ids, so it follows them when they are moved).
export type FragmentOp = 'alt' | 'opt' | 'loop' | 'par' | 'break' | 'critical' | 'ref'

export interface Fragment {
  id: string
  op: FragmentOp
  start: string
  end: string
  // The first operand has no `start` (it begins with the fragment); each later one begins at the message `start`. `guard` is the condition, without brackets.
  operands: { guard: string; start?: string }[]
  // Left / right edge of the frame as participants; absent: the participants the messages in it touch.
  from?: string
  to?: string
  // A reference (`ref`): the diagram it stands for.
  diagram?: string
}

// A bar is named by the message that opens it and its participant; start / end are message ids.
export interface BarSpan {
  key: string
  start: string
  end: string
  // Fractions of a message step below / above the message, for a length that does not end on a message.
  startFrac?: number
  endFrac?: number
}

export interface SequenceMessage {
  id: string
  // Free text about it (optional).
  detail: string
  from: string
  to: string
  kind: MessageKind
  label: string
}

// A node of a deployment diagram: a server or other computer, a device, an execution environment or a database, with the artifacts deployed on it.
export type DeployKind = 'node' | 'device' | 'environment' | 'database' | 'component'

export interface DeployNode {
  id: string
  // Free text about it (optional).
  detail: string
  kind: DeployKind
  name: string
  stereotype: string
  // Its attributes (`ip: 10.0.0.1`, `os: Linux`, ...), one per line.
  attributes: string
  // The artifacts (files, programs, ...) deployed on it, one per line.
  artifacts: string
  // Size set by dragging its handles (0 = fits its own content). The nodes lying inside a sized node are its contents and move with it.
  w: number
  h: number
  x: number
  y: number
}

// A communication path (solid line) or a dependency (dashed arrow); `label` is the protocol or the like.
export type DeployLinkType = 'communication' | 'dependency'

export interface DeployLink extends LineLook {
  id: string
  // Free text about it (optional).
  detail: string
  from: string
  to: string
  type: DeployLinkType
  label: string
}

// A node of a state machine diagram: a state, the initial / final marks or a choice (a branch decided by guards).
// fork / join: a bar that splits one flow into parallel ones, or waits for them all.
export type StateKind = 'state' | 'initial' | 'final' | 'choice' | 'fork' | 'join'

export interface StateNode {
  id: string
  // Free text about it (optional).
  detail: string
  kind: StateKind
  name: string
  // What the state does inside, one per line (entry / ..., do / ..., exit / ...).
  activities: string
  // Size set by dragging the grip (0 = fits its content). A state that holds others is a composite state; they move with it.
  w: number
  h: number
  x: number
  y: number
}

// A transition: `event [guard] / action`, each part optional.
export interface StateTransition extends LineLook {
  id: string
  // Free text about it (optional).
  detail: string
  from: string
  to: string
  trigger: string
  guard: string
  action: string
}

// A node of a component diagram: a component (which can hold others) or an interface (drawn as a small circle).
export type CompKind = 'component' | 'interface'

export interface CompNode {
  id: string
  // Free text about it (optional).
  detail: string
  kind: CompKind
  name: string
  stereotype: string
  // Size set by dragging the grip (0 = fits its content). The components lying inside a sized one are its parts and move with it. Not used by interfaces.
  w: number
  h: number
  x: number
  y: number
}

// `provides`: the component offers the interface (a ball); `requires`: it needs it (a socket); `dependency`: one component uses another.
export type CompLinkType = 'provides' | 'requires' | 'dependency'

export interface CompLink extends LineLook {
  id: string
  // Free text about it (optional).
  detail: string
  from: string
  to: string
  type: CompLinkType
  label: string
}

// A topic of a mind map. The one with no parent is the centre.
export interface Topic {
  id: string
  text: string
  x: number
  y: number
  // Details: a free memo, the planned start and finish ('YYYY-MM-DD' or 'YYYY-MM-DDTHH:mm', empty when unset) and whether it is done.
  memo: string
  start: string
  end: string
  done: boolean
  // How far along it is, 0 to 100 (100 is done).
  progress: number
  // When it was marked done (ms since the epoch; 0 when not done).
  doneAt: number
}

// A branch from a topic to one of its children (a topic has at most one parent), or, with `rel`, a relation line between any two topics (it is not part of the tree).
export interface Branch {
  id: string
  // Free text about it (optional).
  detail: string
  from: string
  to: string
  rel?: boolean
}

// The colours of one object (a box, a line, a memo): the background and the line. Unset means the kind's own look.
export interface ObjStyle {
  fill?: string
  stroke?: string
}

// What every diagram has, whatever its kind.
interface DiagramBase {
  id: string
  name: string
  notes: Note[]
  // Colours chosen for objects of the diagram, by the id the object has on the board (a memo's is `note:<id>`). Every kind shares this.
  styles?: Record<string, ObjStyle>
  // Detailed design written in Markdown for objects of the diagram, by the same ids as `styles`.
  docs?: Record<string, string>
}

export interface ErDiagram extends DiagramBase {
  type: 'er'
  placements: Placement[]
  relations: Relation[]
}

export interface UcDiagram extends DiagramBase {
  type: 'usecase'
  ucPlacements: UcPlacement[]
  ucLinks: UcLink[]
  boundaries: Boundary[]
}

export interface ClassDiagram extends DiagramBase {
  type: 'class'
  classes: ClassBox[]
  relations: ClassRelation[]
  packages: ClassPackage[]
  // How much of each class is shown: everything, its attributes only, or its name only.
  show: 'all' | 'attrs' | 'name'
}

export interface ActivityDiagram extends DiagramBase {
  type: 'activity'
  nodes: ActivityNode[]
  flows: ActivityFlow[]
  lanes: ActivityLane[]
}

export interface SequenceDiagram extends DiagramBase {
  type: 'sequence'
  participants: Participant[]
  messages: SequenceMessage[]
  // Activation bars whose length was set by hand (the others follow from the messages).
  barSpans: BarSpan[]
  // Combined fragments (alt / opt / loop ...) drawn around a run of messages.
  fragments: Fragment[]
}

export interface DeploymentDiagram extends DiagramBase {
  type: 'deployment'
  nodes: DeployNode[]
  links: DeployLink[]
}

export interface StateDiagram extends DiagramBase {
  type: 'state'
  states: StateNode[]
  transitions: StateTransition[]
}

export interface ComponentDiagram extends DiagramBase {
  type: 'component'
  components: CompNode[]
  links: CompLink[]
}

export interface MindmapDiagram extends DiagramBase {
  type: 'mindmap'
  topics: Topic[]
  branches: Branch[]
}

// The kinds made of boxes and lines that differ only in their parts (see diagrams/box): what the kinds are and how they look is in each kind's definition.
export type BoxDiagramType =
  | 'package'
  | 'object'
  | 'composite'
  | 'profile'
  | 'communication'
  | 'overview'
  | 'flowchart'
  | 'screenflow'
  | 'gitbranch'
  | 'gitgraph'
  | 'wireframe'
  | 'network'
  | 'sysml1bdd'
  | 'sysml1ibd'
  | 'sysml1req'
  | 'sysml1par'
  | 'sysmlrequirement'
  | 'sysmlstructure'
  | 'sysmlinterconnect'
  | 'sysmlaction'
  | 'sysmlstate'

export interface BoxNode {
  id: string
  // Free text about it (optional).
  detail: string
  kind: string
  name: string
  stereotype: string
  // The lines inside the box (an object's values, a stereotype's attributes ...).
  body: string
  // What it stands for in another diagram (an object's class, a frame's sequence diagram).
  link?: DiagramLink
  // Size set by dragging the grip (0 = fits its content). The boxes lying inside a sized container are its parts and move with it.
  w: number
  h: number
  x: number
  y: number
}

export interface BoxLink extends LineLook {
  id: string
  // Free text about it (optional).
  detail: string
  from: string
  to: string
  type: string
  label: string
  // Written at each end (multiplicities).
  fromEnd: string
  toEnd: string
}

export interface BoxDiagram extends DiagramBase {
  type: BoxDiagramType
  nodes: BoxNode[]
  links: BoxLink[]
}

// A lifeline of a timing diagram: its states from top to bottom, and the state it enters at each change.
export interface TimingLine {
  id: string
  detail: string
  name: string
  // One state per line.
  states: string
  changes: { at: number; state: string }[]
  x: number
  y: number
}

// A message between two lifelines at a moment.
export interface TimingMessage {
  id: string
  detail: string
  from: string
  to: string
  at: number
  // When it arrives, if later than it is sent (a slanted arrow); absent: at the same moment (upright).
  until?: number
  label: string
}

export interface TimingDiagram extends DiagramBase {
  type: 'timing'
  // How many time steps the axis has, and the unit written under it.
  ticks: number
  unit: string
  lines: TimingLine[]
  messages: TimingMessage[]
  // Vertical lines across all lifelines at a moment (a deadline, a timeout), movable.
  markers?: TimingMarker[]
}

export interface TimingMarker {
  id: string
  at: number
  label: string
  dashed?: boolean
}

// One variant per diagram kind; a new kind adds its own variant here and nothing else changes shape.
// Tasks are registered from any object or diagram and kept in the project (`Project.tasks`); the task list diagram (one per project) shows them all.
export type TaskStatus = 'todo' | 'doing' | 'done'
export type TaskPriority = 'low' | 'normal' | 'high' | 'urgent'
// Where a task was registered from (what the person had chosen), kept as it was then so that it still reads when that is gone. `objectId` is empty for the diagram itself.
export interface TaskOrigin {
  diagramId: string
  diagramName: string
  diagramType: DiagramType
  objectId: string
  objectName: string
  // The kind of the object (e.g. 画面, テーブル), empty when the diagram kind does not tell.
  objectKind: string
}
export interface Task {
  id: string
  title: string
  note: string
  status: TaskStatus
  priority: TaskPriority | ''
  assignee: string
  // Planned start, 'YYYY-MM-DD' or ''.
  start: string
  // Planned effort in hours (null: not given).
  hours: number | null
  // How far it has come, in per cent, in steps of 5 (0 when not begun).
  progress: number
  // The value chosen for each task field of the project (see `Project.taskFields`), by the id of the field; a missing one is not set.
  fields: Record<string, string>
  origin: TaskOrigin | null
  // Made by the AI (the assistant or an MCP client): the list can show and pick these apart from the ones people made.
  ai?: boolean
  // The work done on it (the actual effort), one entry for a day and a person.
  works?: TaskWork[]
  // The planned periods (a start and an end each): one task can be planned in several stretches. `start` is then the earliest start.
  periods?: TaskPeriod[]
  createdAt: number
  updatedAt: number
}
export interface TaskPeriod {
  id: string
  // 'YYYY-MM-DD', the first and the last day (the end is not before the start).
  start: string
  end: string
}
export interface TaskWork {
  id: string
  // The day the work was done, 'YYYY-MM-DD'.
  date: string
  // Hours worked.
  hours: number
  who: string
  note: string
}
// A classification of the project's tasks that the people of the project define (版 / 工程...): a name and the values to choose from.
export interface TaskField {
  id: string
  name: string
  options: string[]
  // The choice a new task starts with; one of `options`, or none.
  default?: string
}
// How the task list is grouped: by itself from where the task was made (auto), or by one field.
// `field:<id>`: by a task field of the project.
// `none`: not grouped (the sort order then holds for the whole list).
export type TaskGroupBy = 'none' | 'auto' | 'diagram' | 'kind' | 'priority' | 'assignee' | 'status' | `field:${string}`
// What the tasks of the list can be ordered by: a fixed item, or a task field (`field:<id>`).
export type TaskSortKey = 'status' | 'priority' | 'start' | 'hours' | 'progress' | `field:${string}`
export type HoursUnit = 'h' | 'd' | 'm'
export interface TasklistDiagram extends DiagramBase {
  type: 'tasklist'
  groupBy: TaskGroupBy
  hideDone: boolean
  // The order of the tasks within a group: by a task field (`field:<id>`, in the order of its choices), else the usual order; descending when `sortDesc`.
  sortBy?: TaskSortKey
  // The columns of the table that are not shown (see columnsOf); the title is always shown.
  hiddenColumns?: string[]
  // The unit the effort is shown in: hours (the default), days or months (see HOURS_PER); the tasks keep hours.
  hoursUnit?: HoursUnit
  // How many hours a person-day is (8 when not given); a person-month is 20 days.
  hoursPerDay?: number
  sortDesc?: boolean
  // How the tasks are shown: as a table (the default) or as a Gantt chart, and how wide a day is in the chart (the day by default).
  viewMode?: 'table' | 'gantt' | 'work'
  ganttScale?: GanttScale
  // The levels the work log is grouped by, in order: `who`, `task`, `month`, `day` or `field:<id>` (the tasks by default).
  workGroups?: string[]
  // The public holidays that are days off (Japan when not given), and the days the people set: a day off, or a day worked that would have been off.
  holidayCountry?: HolidayCountry
  calendar?: CalendarDay[]
}
export type HolidayCountry = 'jp' | 'us' | 'uk' | 'none'
export interface CalendarDay {
  // 'YYYY-MM-DD'
  date: string
  kind: 'off' | 'work'
  name: string
}
export type GanttScale = 'day' | 'week' | 'month'

export type Diagram = TasklistDiagram | ErDiagram | UcDiagram | ClassDiagram | ActivityDiagram | SequenceDiagram | DeploymentDiagram | StateDiagram | ComponentDiagram | MindmapDiagram | BoxDiagram | TimingDiagram

// Options of a database sequence (an entity of kind 'sequence'). Numbers are kept as text so bigint limits survive; '' means "the database default".
export interface SequenceOptions {
  type: string // smallint | integer | bigint, '' = default
  start: string
  increment: string
  min: string
  max: string
  cache: string
  cycle: boolean
  ownedBy?: { schema: string; table: string; column: string }
}

export interface Project {
  version: 2
  // Format revision within version 2; steps from older revisions are applied when a file is opened (see project.ts).
  schema?: number
  id: string
  name: string
  createdAt: number
  updatedAt: number
  categories: Category[]
  entities: Entity[]
  actors: Actor[]
  useCases: UseCase[]
  diagrams: Diagram[]
  // Tasks registered from objects and diagrams (see the task list diagram).
  tasks?: Task[]
  // The task fields (classifications such as version or process) that the tasks can be given.
  taskFields?: TaskField[]
  // The design rules of this project, written by the people who work on it. The AI follows them; they travel with the project (saved on the server too, so the team shares them).
  rules?: string
  // When each shared object (by id) was made (`c`) and last changed (`u`), in ms; see stamps.ts.
  stamps?: Record<string, { c: number; u: number }>
}
