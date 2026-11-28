// Plugin API v1. Plugins never see the app's internal types: they get the plain JSON described here.

export const API_VERSION = 1

// Objects a plugin can add an action to. `system` actions are icons in the header bar, not tied to any object.
// Relation / note / actor / use case come later.
export const TARGETS = ['entity', 'column', 'diagram', 'project', 'system'] as const
export type PluginTarget = (typeof TARGETS)[number]

export type PluginPermission = 'network'
export const PERMISSIONS: PluginPermission[] = ['network']

export interface PluginAction {
  target: PluginTarget
  id: string
  label: string
  // SVG path data (24x24 viewBox), like the app's own icons.
  icon?: string
  // The app asks for a file first and passes it to run() as input.file (a File; read it with file.stream() / file.text()).
  // `as: 'project'`: the file is a .webuml project; the app reads it and passes it as input.before (same shape as the current project) instead.
  file?: { accept: string; as?: 'project' }
  // `target: 'diagram'` only: the icon sits in the ER diagram's header bar, but the action covers the whole project (input.target is then 'project').
  scope?: 'project'
  // Choices the user makes before the action runs (shown in a dialog); the picked values arrive in input.options.
  options?: PluginOption[]
  // Seconds the code may run; default 10. Long jobs such as reading a big dump declare more (up to 600).
  timeout?: number
}

export interface PluginOption {
  id: string
  label: string
  choices: { value: string; label: string }[]
}

export interface PluginManifest {
  id: string
  name: string
  version: string
  apiVersion: number
  description?: string
  author?: string
  permissions: PluginPermission[]
  contributes: PluginAction[]
}

// One file: the manifest plus the code. The code defines a global `run(input)` (may be async) and returns a PluginResult.
export interface PluginPackage extends PluginManifest {
  code: string
}

export interface InstalledPlugin {
  pkg: PluginPackage
  builtin?: boolean
  // Where it was fetched from (for updates); empty when added from a file.
  source: string
  installedAt: number
  // SHA-256 of the code (hex), shown at install time.
  hash: string
  // Permissions the user allowed.
  granted: PluginPermission[]
}

export interface PublicColumn {
  id: string
  logicalName: string
  physicalName: string
  type: string
  length: string
  pk: boolean
  fk: boolean
  notNull: boolean
  comment: string
  // SQL expression as written in DDL, e.g. 0, 'abc', CURRENT_TIMESTAMP; empty for none.
  default: string
  unique: boolean
  identity: boolean
  check: string
  // Where this column points when it is (part of) a foreign key; for a composite key, its counterpart in the parent.
  ref?: { schema: string; table: string; column: string }
}

export interface PublicForeignKey {
  id: string
  name: string
  // Column physical names of this table and of the parent, in matching order.
  columns: string[]
  ref: { schema: string; table: string; columns: string[] }
  onDelete: string
  onUpdate: string
  // True when the key columns are part of this table's primary key (identifying relationship).
  identifying: boolean
}

export interface PublicRelation {
  id: string
  from: { id: string; physicalName: string; logicalName: string }
  to: { id: string; physicalName: string; logicalName: string }
  // 1-1 / 1-n / n-1 / n-n, plus what each end allows.
  type: string
  fromKind: string
  toKind: string
  label: string
}

export interface PublicIndex {
  id: string
  name: string
  unique: boolean
  // Column physical names, in order.
  columns: string[]
}

export interface PublicSequence {
  id: string
  schema: string
  name: string
  // '' means the database default for each of these.
  type: string
  start: string
  increment: string
  min: string
  max: string
  cache: string
  cycle: boolean
  comment: string
  ownedBy?: { schema: string; table: string; column: string }
}

export interface PublicEntity {
  id: string
  kind: 'table' | 'view'
  schema: string
  logicalName: string
  physicalName: string
  comment: string
  columns: PublicColumn[]
  foreignKeys: PublicForeignKey[]
  indexes: PublicIndex[]
  // Relations of the open diagram that touch this table.
  relations: PublicRelation[]
}

export interface PluginInput {
  apiVersion: number
  action: string
  target: PluginTarget
  project: { name: string }
  diagram: { id: string; name: string; type: string } | null
  // The selected table(s); for `column` / `entity`. For `diagram` / `project`: every table.
  entities: PublicEntity[]
  // First of `entities`, for convenience.
  entity?: PublicEntity
  // Sequences: all of them for `project` / `system`; otherwise only those the tables use (a nextval() default or ownership).
  sequences: PublicSequence[]
  // For `column`.
  column?: PublicColumn
  // For an action that declares `file`.
  file?: File
  // For an action that declares `file: { as: 'project' }`: the chosen .webuml file, in the same shape as the current project.
  before?: { project: { name: string }; entities: PublicEntity[]; sequences: PublicSequence[] }
  // For an action that declares `options`: option id -> chosen value.
  options?: Record<string, string>
}

// A table read from a database dump. The app shows what would change and lets the user choose before applying.
export interface ImportColumn {
  name: string
  type: string
  length: string
  notNull: boolean
  pk: boolean
  default?: string
  unique?: boolean
  identity?: boolean
  check?: string
  comment: string
}

// Column names throughout; `ref` is the parent table.
export interface ImportForeignKey {
  name: string
  columns: string[]
  ref: { schema: string; table: string; columns: string[] }
  onDelete: string
  onUpdate: string
}

export interface ImportIndex {
  name: string
  unique: boolean
  columns: string[]
}

export interface ImportTable {
  schema: string
  name: string
  kind: 'table' | 'view' | 'sequence'
  comment: string
  columns: ImportColumn[]
  sequence?: Omit<ImportSequence, 'schema' | 'name' | 'comment'>
  foreignKeys?: ImportForeignKey[]
  indexes?: ImportIndex[]
  // Partitions: the parent's "schema.name".
  partitionOf?: string
}

export interface ImportSequence {
  schema: string
  name: string
  type: string
  start: string
  increment: string
  min: string
  max: string
  cache: string
  cycle: boolean
  comment: string
  ownedBy?: { schema: string; table: string; column: string }
}

export interface ImportResult {
  type: 'import'
  title?: string
  tables: ImportTable[]
  sequences?: ImportSequence[]
  // Schemas the source contains; tables missing from these count as removed.
  schemas: string[]
}

export type PluginResult =
  | { type: 'text'; text: string; title?: string; language?: string; filename?: string; notes?: string[] }
  // A file to download: `text` for text, `base64` for binary (xlsx etc.); `summary` is shown to the user.
  | { type: 'file'; filename: string; mime: string; text?: string; base64?: string; summary?: string }
  | ImportResult
