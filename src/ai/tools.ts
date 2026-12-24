import { layoutClasses } from '../diagrams/class/layout'
import { newClassBox, newRelation } from '../diagrams/class/model'
import { newColumn, newEntity, newForeignKey, removeEntities, splitType, syncKeys, withEnds } from '../diagrams/er/model'
import { toAiMarkdown } from '../diagrams/aiMarkdown'
import { projectIndex, readObject, searchDesign } from './index'
import { listTasks, planTasks } from './taskTools'
import { tidierOf } from '../diagrams/tidyKinds'
import { elementsOf } from '../diagrams/links'
import { modelOf } from '../diagrams/models'
import { DIAGRAM_DOC, withDoc } from '../docs/docs'
import { parsePackage } from '../plugins/validate'
import { BOX_CONFIGS, boxApply, boxConfigOf, boxKindsText, componentApply, timingApply } from './box'
import { deploymentApply } from './deploy'
import { mindmapApply } from './mindmap'
import { activityApply, sequenceApply, stateApply, usecaseApply } from './uml'
import type { PluginPackage } from '../plugins/types'
import { uid } from '../util'
import { gitgraphApply } from './gitgraph'
import type { ClassDiagram, ClassKind, ClassRelType, Column, Diagram, EndKind, Entity, ErDiagram, FkAction, ForeignKey, Project, UcDiagram, DeploymentDiagram, BoxDiagram, ComponentDiagram, MindmapDiagram, TimingDiagram } from '../types'
import { FK_ACTIONS } from '../types'

// What the AI can do to a project: a few tools it calls by name with JSON. Each one is a function of the project, so the result is checked, undoable as one step, and testable.
// Reading works for every kind of diagram (the diagram as PlantUML / Mermaid / SysML text); writing is for ER and class diagrams.

export interface ToolDef {
  name: string
  description: string
  input_schema: Record<string, unknown>
}
export interface ToolResult {
  project: Project
  output: string
  isError?: boolean
}
type Input = Record<string, any>

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const list = <T = any>(v: unknown): T[] => (Array.isArray(v) ? v : [])
const low = (s: string) => s.trim().toLowerCase()
const lines = (v: unknown) =>
  Array.isArray(v)
    ? v
        .map((x) => String(x).trim())
        .filter(Boolean)
        .join('\n')
    : str(v)
const bad = (project: Project, message: string): ToolResult => ({ project, output: message, isError: true })
const MAX_READ = 30_000
const MAX_PROJECT = 120_000

// How to use the design for the next phase.
const PURPOSE: Record<string, string> = {
  implementation:
    'Purpose: implementation. Tables become DDL / migrations and models (keys, NOT NULL, UNIQUE, FK actions as drawn); classes become types; sequence diagrams give the order of calls and the interfaces; state diagrams give the allowed transitions. Follow the Markdown detailed design where it exists. Do not decide what the design does not say: list the open points and ask.',
  test:
    'Purpose: test. Derive test cases and trace each one to the design element it comes from: each use case flow (basic, alternative, exception) becomes cases; state diagrams give transition cases and invalid-transition cases; ER constraints (NOT NULL, UNIQUE, FK, defaults) give data cases; limits and rules in the Markdown give boundary cases. Report what the design leaves untestable or unclear.',
  review:
    'Purpose: review. Check the design for consistency: names that differ between diagrams, FKs without a relation, use cases without a flow or actor, states without a way out, missing detailed design. Report findings; do not change anything unless asked.',
}

const BOX_TYPES = BOX_CONFIGS.map((c) => c.type as string)
// The kinds of diagram the tools can fill.
const WRITABLE = ['er', 'class', 'sequence', 'usecase', 'activity', 'state', 'deployment', 'component', 'timing', 'mindmap', 'gitgraph', ...BOX_TYPES]

export const TOOLS: ToolDef[] = [
  {
    name: 'list_diagrams',
    description: 'List the diagrams of the open project (id, type, name, a one-line summary).',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'read_diagram',
    description: 'Read one diagram as text: its code (PlantUML or the closest format of its kind), the lists of its kind, the detailed design written in Markdown per object, and the memos. Use it to see what a diagram holds before changing it.',
    input_schema: { type: 'object', properties: { diagram: { type: 'string', description: 'Diagram id or name' } }, required: ['diagram'] },
  },
  {
    name: 'project_index',
    description:
      'A map of the project in one short text: every diagram, and in it every object (table, class, use case ...) in one line, with how long its detailed design (Markdown) is and what it points to. ' +
      'Read this first for a large project, then read only the objects you need with read_object or search_design, instead of read_project.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'search_design',
    description:
      'Search the names, columns, members, use case fields, detailed design (Markdown) and memos of the project for a text (not case sensitive). Returns lines like `diagram > object : text around the match`; pass the diagram and object to read_object.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'The text to look for' },
        types: { type: 'array', items: { type: 'string' }, description: 'Only diagrams of these types (er, class, usecase ...); default all' },
        limit: { type: 'number', description: 'Most lines to return (default 20)' },
      },
      required: ['query'],
    },
  },
  {
    name: 'read_object',
    description: 'Read one object: its columns or members or fields, what it points to, its detailed design (Markdown) and the memos about it. Narrower than read_diagram. `diagram` may be left empty to look in every diagram.',
    input_schema: {
      type: 'object',
      properties: { diagram: { type: 'string', description: 'Diagram id or name (optional)' }, object: { type: 'string', description: 'Name of the object, as project_index or search_design shows it' } },
      required: ['object'],
    },
  },
  {
    name: 'read_project',
    description:
      'Read the whole design in one go, for the next phase: the design rules, every diagram as code, the lists of each kind (e.g. use case specifications), the detailed design written in Markdown per object, and the memos. ' +
      'Read this before implementing or writing tests. `purpose` adds guidance on how to use the design for that work.',
    input_schema: {
      type: 'object',
      properties: {
        purpose: { type: 'string', enum: ['implementation', 'test', 'review'], description: 'What the design will be used for' },
        diagrams: { type: 'array', items: { type: 'string' }, description: 'Only these diagrams (id or name); default all' },
        docs: { type: 'boolean', description: 'false leaves out the detailed design (Markdown): for a large project, read the diagrams first, then the texts of the diagram you work on with read_diagram' },
      },
    },
  },
  {
    name: 'set_doc',
    description:
      'Write the detailed design (Markdown) of one object of a diagram, e.g. the rules, states and error cases of a table, class or use case; or of the diagram itself when `object` is empty. An empty `markdown` clears it. ' +
      'Keep what a person wrote unless asked to change it: read it first and extend it.',
    input_schema: {
      type: 'object',
      properties: {
        diagram: { type: 'string', description: 'Diagram id or name' },
        object: { type: 'string', description: 'Name of the table, class, use case, ... (empty for the diagram itself)' },
        markdown: { type: 'string' },
      },
      required: ['diagram', 'markdown'],
    },
  },
  {
    name: 'list_tasks',
    description:
      'The tasks of the project (the task list): id, title, status, priority, assignee, start, hours, progress, the values of the task fields, where each came from (diagram and object), whether the AI made it; and the task fields with their choices. ' +
      'Read this before planning, so that you do not add what is already there.',
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'plan_tasks',
    description:
      'Add, update and remove tasks of the project in one call (all or nothing; at most 100 tasks). Use it to plan the work from the design: read the design (project_index, read_object ...) and list_tasks first, then add one task per piece of work. ' +
      'Each task to add needs a title; give `diagram` and `object` (a name as project_index shows it) so that it points to what it is made from. A task that has the same title and origin as one that exists is not added again. ' +
      'Tasks you add are marked as made by the AI. To change a task give its `id` and only what changes. You can remove only tasks that the AI made (`remove`: ids). ' +
      'Never invent dates, hours or people the person did not give: leave them out, or say they are estimates in the note.',
    input_schema: {
      type: 'object',
      properties: {
        tasks: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'The id of a task to update (leave out to add one)' },
              title: { type: 'string' },
              note: { type: 'string', description: 'What to do, and the basis (e.g. the rule in the design)' },
              status: { type: 'string', enum: ['todo', 'doing', 'done'] },
              priority: { type: 'string', enum: ['', 'low', 'normal', 'high', 'urgent'] },
              assignee: { type: 'string' },
              start: { type: 'string', description: 'YYYY-MM-DD' },
              hours: { type: 'number', description: 'Planned effort in hours (the screen may show it in days)' },
              progress: { type: 'number', description: '0 to 100, in steps of 5' },
              fields: { type: 'object', description: 'Task fields as {field name: choice}; only the choices defined in list_tasks' },
              diagram: { type: 'string', description: 'The diagram it is made from (id or name)' },
              object: { type: 'string', description: 'The object of that diagram (table, class, use case, screen ...); empty for the diagram itself' },
            },
          },
        },
        remove: { type: 'array', items: { type: 'string' }, description: 'Ids of tasks made by the AI to delete' },
      },
    },
  },
  {
    name: 'create_diagram',
    description: 'Add an empty diagram to the project. Diagrams of these kinds can be filled by the tools below.',
    input_schema: { type: 'object', properties: { type: { type: 'string', enum: WRITABLE }, name: { type: 'string' } }, required: ['type', 'name'] },
  },
  {
    name: 'propose_plugin',
    description:
      'Propose a local plugin: a small JavaScript program that adds a button to WebUML which turns the tables of the project into text or a file (a DDL variant, an ORM class, a spec document, a CSV, a data dictionary...). ' +
      'It is NOT installed by this call: the person reads the code and presses Install. Use it when the person wants an output or a conversion the app does not have.\n' +
      'The code is plain JavaScript (no imports, no DOM, no network) that defines a global function `run(input)` (may be async) and returns { type: "text", text, title?, language?, filename? } or { type: "file", filename, mime, text }.\n' +
      'input: { project: { name }, diagram: { id, name, type } | null, options?, file? (a File, when `accept` is given: read it with await file.text()), ' +
      'entities: [{ id, kind: "table"|"view", schema, logicalName, physicalName, comment, columns: [{ logicalName, physicalName, type, length, pk, fk, notNull, comment, default, unique, identity, check }], ' +
      'foreignKeys: [{ columns: [physical names], ref: { table, columns: [physical names] }, onDelete, onUpdate }], indexes: [{ name, unique, columns }], relations }], entity? (the first of entities), column? (target column) }.\n' +
      'target says where the button appears and what `entities` holds: "entity" (the table the person selected), "column", "diagram" (every table of the open ER diagram), "project" (every table), "system" (a header icon). Write robust code: check for empty lists, escape names, keep the output deterministic.',
    input_schema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Letters, digits, . _ - (3-80), e.g. local.java-entity' },
        name: { type: 'string', description: 'Shown in the plugin list' },
        description: { type: 'string' },
        label: { type: 'string', description: 'The button label (up to 30 characters)' },
        target: { type: 'string', enum: ['entity', 'column', 'diagram', 'project', 'system'] },
        accept: { type: 'string', description: 'Only when the plugin reads a file the person picks, e.g. ".csv,.txt"' },
        code: { type: 'string' },
      },
      required: ['id', 'name', 'label', 'target', 'code'],
    },
  },
  {
    name: 'sequence_apply',
    description:
      'Write a sequence diagram as a whole: its participants (lifelines, left to right) and its messages in order. What you give becomes the diagram; participants and messages that match the existing ones keep their memos. ' +
      'Fragments (alt, opt, loop, par, break, critical) wrap messages by their numbers (1-based, in the order of `messages`).',
    input_schema: {
      type: 'object',
      properties: {
        diagram: { type: 'string', description: 'Sequence diagram id or name' },
        participants: {
          type: 'array',
          items: { type: 'object', properties: { name: { type: 'string' }, kind: { type: 'string', enum: ['participant', 'actor'], description: 'actor draws a person' } }, required: ['name'] },
        },
        messages: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              from: { type: 'string', description: 'Participant name' },
              to: { type: 'string', description: 'Participant name (the same as from for a call to itself)' },
              label: { type: 'string', description: 'e.g. login(id, password)' },
              kind: { type: 'string', enum: ['sync', 'async', 'return', 'create', 'destroy'], description: 'sync is the default; return is the dashed reply' },
            },
            required: ['from', 'to'],
          },
        },
        fragments: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              op: { type: 'string', enum: ['alt', 'opt', 'loop', 'par', 'break', 'critical'] },
              from_message: { type: 'integer', description: 'Number of the first message inside' },
              to_message: { type: 'integer', description: 'Number of the last message inside' },
              guards: { type: 'array', items: { type: 'string' }, description: 'The condition of each operand (without brackets); loop: the repeat condition' },
              operand_starts: { type: 'array', items: { type: 'integer' }, description: 'alt / par: the message number where the 2nd, 3rd... operand begins' },
            },
            required: ['op', 'from_message', 'to_message'],
          },
        },
      },
      required: ['diagram', 'participants', 'messages'],
    },
  },
  {
    name: 'tidy_diagram',
    description:
      'Put the boxes of an ER, use case, class, state machine, deployment, component, mind map, activity or box-and-line diagram (package, flowchart ...) in order: connected boxes are laid in layers along their lines (a parent table before its children; people on the left, use cases in the middle, external systems on the right), so that lines cross less and nothing lies on another. ' +
      'Only the positions change (and the system frame of a use case diagram is fitted around its use cases). A new diagram is put in order automatically when it is first filled; call this for a diagram that already had boxes and is hard to read (positions a person placed by hand are replaced).',
    input_schema: {
      type: 'object',
      properties: {
        diagram: { type: 'string', description: 'ER diagram or use case diagram id or name' },
        direction: { type: 'string', enum: ['LR', 'TB', 'RL', 'BT'], description: 'Which way the lines run (ER, class, state, deployment, component and the box kinds): left to right, top to bottom, ... Use case: LR puts the people left and the systems right of a column of use cases, TB puts them above and below a row. Default: the kind\'s usual one' },
        spacing: { type: 'string', enum: ['narrow', 'normal', 'wide'] },
        sides: { type: 'string', enum: ['both', 'right'], description: 'Mind map: branches on both sides of the centre, or on the right only' },
      },
      required: ['diagram'],
    },
  },
  {
    name: 'deployment_apply',
    description:
      'Add or change the nodes and links of a deployment diagram (where things run: servers, devices, databases, runtime environments, and the artifacts on them), found by name. ' +
      'A node can sit inside another (`parent`: a runtime environment inside a server, an app inside a runtime environment); the outer node is drawn around its contents. Give the parent in `nodes` as well. ' +
      'A link joins two nodes (a communication path, with the protocol as `label`; `dependency` for a dependency). A new diagram is laid out automatically; when you set a parent, the whole diagram is laid out again.',
    input_schema: {
      type: 'object',
      properties: {
        diagram: { type: 'string', description: 'Deployment diagram id or name' },
        nodes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              kind: { type: 'string', enum: ['node', 'device', 'environment', 'database', 'component'], description: 'node (a server, default), device (a terminal), environment (a runtime / container), database, component' },
              stereotype: { type: 'string' },
              attributes: { type: 'array', items: { type: 'string' }, description: 'e.g. "OS: Ubuntu 24.04", "ip: 10.0.0.1"' },
              artifacts: { type: 'array', items: { type: 'string' }, description: 'Files / programs deployed on it, e.g. "server.js"' },
              parent: { type: 'string', description: 'Name of the node that holds this one ("" = top level)' },
              note: { type: 'string' },
            },
            required: ['name'],
          },
        },
        links: {
          type: 'array',
          items: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' }, label: { type: 'string', description: 'e.g. HTTPS, SQL / 5432' }, type: { type: 'string', enum: ['communication', 'dependency'] } }, required: ['from', 'to'] },
        },
        remove_nodes: { type: 'array', items: { type: 'string' } },
      },
      required: ['diagram'],
    },
  },
  {
    name: 'component_apply',
    description:
      'Add or change the components and interfaces of a component diagram, found by name. A component can hold others (`parent`; give the parent in `nodes` too). Lines: `provides` (a component offers an interface), `requires` (it needs one), `dependency`. ' +
      'A new diagram is laid out automatically; when you set a parent, the whole diagram is laid out again.',
    input_schema: {
      type: 'object',
      properties: {
        diagram: { type: 'string', description: 'Component diagram id or name' },
        nodes: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, kind: { type: 'string', enum: ['component', 'interface'] }, stereotype: { type: 'string' }, parent: { type: 'string' }, note: { type: 'string' } }, required: ['name'] } },
        links: { type: 'array', items: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' }, type: { type: 'string', enum: ['provides', 'requires', 'dependency'] }, label: { type: 'string' } }, required: ['from', 'to'] } },
        remove_nodes: { type: 'array', items: { type: 'string' } },
      },
      required: ['diagram'],
    },
  },
  {
    name: 'box_apply',
    description:
      'Add or change the boxes and lines of a diagram made of boxes and lines, found by name: package, object, composite structure, profile, communication, interaction overview, flowchart, screen flow, screen layout (wireframe), network, and the SysML kinds. ' +
      'The kinds of boxes and lines depend on the diagram; the diagram tells which it is. A box of a kind that can hold others may hold boxes (`parent`; give the parent in `nodes` too). A new diagram is laid out automatically. In a screen layout diagram, put a `screen` first, then its parts (header, text, image, input, select, checkbox, button, list, tabs; `body` gives the rows of a list or the tabs) with `parent` set to the screen (or to a `section` inside it): the parts are stacked top to bottom in the order given. In a screen flow, a screen can name the screen layout diagram it is drawn in with `layout`. ' +
      'Kinds of each diagram:\n' + boxKindsText(),
    input_schema: {
      type: 'object',
      properties: {
        diagram: { type: 'string', description: 'Id or name of a diagram of one of the kinds above' },
        nodes: { type: 'array', items: { type: 'object', properties: { name: { type: 'string', description: 'Also the key a line names it by' }, kind: { type: 'string', description: 'A box kind of this diagram' }, layout: { type: 'string', description: 'Screen flow only: id or name of the screen layout diagram this screen points to' }, stereotype: { type: 'string' }, body: { type: 'array', items: { type: 'string' }, description: 'The lines inside the box (an object\'s values, a package\'s contents ...)' }, parent: { type: 'string' }, note: { type: 'string' } }, required: ['name'] } },
        links: { type: 'array', items: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' }, type: { type: 'string', description: 'A line kind of this diagram' }, label: { type: 'string' }, from_end: { type: 'string', description: 'Multiplicity at the start' }, to_end: { type: 'string' } }, required: ['from', 'to'] } },
        remove_nodes: { type: 'array', items: { type: 'string' } },
      },
      required: ['diagram'],
    },
  },
  {
    name: 'mindmap_apply',
    description:
      'Write a mind map as a tree: the centre as `root` ({text, children: [...]}), each topic with its own `children`. Written whole: what you give becomes the map; a topic in the same place of the tree with the same text keeps its memo, dates and progress. ' +
      'A topic can carry a `memo`, a planned `start` / `end` (YYYY-MM-DD) and `progress` (0-100). `relations` are lines between any two topics by their text (not part of the tree). The map is laid out automatically: branches to the right and left of the centre.',
    input_schema: {
      type: 'object',
      properties: {
        diagram: { type: 'string', description: 'Mind map id or name' },
        root: { type: 'object', description: 'The centre: {text, memo?, start?, end?, progress?, children?: [topic...]}' },
        roots: { type: 'array', items: { type: 'object' }, description: 'Several centres, instead of `root`' },
        relations: { type: 'array', items: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' } }, required: ['from', 'to'] } },
      },
      required: ['diagram'],
    },
  },
  {
    name: 'timing_apply',
    description:
      'Write a timing diagram: lines (lifelines) by name, each with its `states` (top to bottom) and `changes` (the state it enters at a moment: `at` is a number of time steps), and the `messages` between lines at a moment. ' +
      'Lines are laid out under each other; the time axis grows to fit. `markers` are vertical lines across all lines at a moment (a deadline, a timeout), with a label.',
    input_schema: {
      type: 'object',
      properties: {
        diagram: { type: 'string', description: 'Timing diagram id or name' },
        ticks: { type: 'number', description: 'Number of time steps (optional)' },
        unit: { type: 'string', description: 'Unit written under the axis, e.g. ms' },
        lines: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, states: { type: 'array', items: { type: 'string' } }, changes: { type: 'array', items: { type: 'object', properties: { at: { type: 'number' }, state: { type: 'string' } }, required: ['at', 'state'] } } }, required: ['name'] } },
        messages: { type: 'array', items: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' }, at: { type: 'number' }, until: { type: 'number', description: 'Arrival moment, when later than `at`: a slanted arrow (the message takes time)' }, label: { type: 'string' } }, required: ['from', 'to'] } },
        markers: { type: 'array', items: { type: 'object', properties: { at: { type: 'number' }, label: { type: 'string' }, dashed: { type: 'boolean' } }, required: ['at'] } },
      },
      required: ['diagram'],
    },
  },
  {
    name: 'gitgraph_apply',
    description:
      'Write a branch history diagram (Git graph): a horizontal line for each branch, a circle for each commit lying on its branch, and arrows for merges and branch points. It is written whole each time (read it first to change one): ' +
      '`branches` top to bottom (main first), `commits` in the order they happened (left to right), each with its `branch`, a short unique `name` (the message) and an optional `tag` (a release such as v1.0). ' +
      'Commits that follow each other on one branch are joined automatically. `links` are the other lines between commits by name: `branch` (the commit a new branch starts from -> the first commit of that branch) and `merge` (the last commit of a branch -> the commit that takes it in; write the method such as squash or --no-ff in `label`). ' +
      'Branches and commits are laid out here. For the rules of branches (which branches exist, how they are used) draw a branch strategy diagram with box_apply instead.',
    input_schema: {
      type: 'object',
      properties: {
        diagram: { type: 'string', description: 'Branch history diagram id or name' },
        branches: { type: 'array', items: { type: 'string' }, description: 'Branch names, top to bottom' },
        commits: {
          type: 'array',
          items: { type: 'object', properties: { name: { type: 'string', description: 'Short message, unique in the diagram' }, branch: { type: 'string' }, tag: { type: 'string', description: 'e.g. v1.0' } }, required: ['name', 'branch'] },
        },
        links: {
          type: 'array',
          items: { type: 'object', properties: { from: { type: 'string', description: 'Commit name' }, to: { type: 'string', description: 'Commit name' }, type: { type: 'string', enum: ['merge', 'branch'] }, label: { type: 'string' } }, required: ['from', 'to'] },
        },
      },
      required: ['diagram', 'branches', 'commits'],
    },
  },
  {
    name: 'usecase_apply',
    description:
      'Add or change actors and use cases of a use case diagram, found by name. Actors and use cases belong to the whole project (a use case has its specification: summary, flows...). Everything named here is put on the diagram, and the diagram is laid out again. ' +
      'Lines: actor - use case (association), use case - use case (include, extend, generalization), actor - actor (generalization). A use case with a primary or secondary actor is linked to it automatically, so do not repeat those lines in links. ' +
      'Keep it simple at first: a few main actors and use cases, one primary actor per use case, and add secondary actors, include / extend / generalization and extra lines later, only when the person asks or the need is clear. Many lines make the diagram hard to read.',
    input_schema: {
      type: 'object',
      properties: {
        diagram: { type: 'string', description: 'Use case diagram id or name' },
        boundary: { type: 'string', description: 'The system boundary frame around the use cases, named e.g. "注文システム"' },
        actors: {
          type: 'array',
          items: {
            type: 'object',
            properties: { name: { type: 'string' }, kind: { type: 'string', enum: ['person', 'system'], description: 'system = an external system' }, note: { type: 'string' } },
            required: ['name'],
          },
        },
        use_cases: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'A verb phrase, e.g. 注文する' },
              summary: { type: 'string' },
              primary_actor: { type: 'string' },
              secondary_actors: { type: 'array', items: { type: 'string' } },
              preconditions: { type: 'string' },
              postconditions: { type: 'string' },
              basic_flow: { type: 'array', items: { type: 'string' }, description: 'Numbered steps, e.g. "1. 利用者が商品を選ぶ"' },
              alternative_flows: { type: 'array', items: { type: 'string' } },
              exception_flows: { type: 'array', items: { type: 'string' } },
            },
            required: ['name'],
          },
        },
        links: {
          type: 'array',
          items: {
            type: 'object',
            properties: { from: { type: 'string' }, to: { type: 'string' }, type: { type: 'string', enum: ['association', 'include', 'extend', 'generalization'] } },
            required: ['from', 'to'],
          },
          description: 'include / extend point from the base use case to the included / extending one',
        },
        remove_actors: { type: 'array', items: { type: 'string' } },
        remove_use_cases: { type: 'array', items: { type: 'string' } },
      },
      required: ['diagram'],
    },
  },
  {
    name: 'activity_apply',
    description:
      'Write an activity diagram as a whole: its nodes and the flows between them (what you give becomes the diagram; matching nodes keep their memos). Nodes are named by a short `key`; flows use the keys. ' +
      'A decision has several outgoing flows with guards; a fork / join is a bar node. With `lanes` (swimlanes: who does what) give each node its lane. The nodes are laid out top to bottom.',
    input_schema: {
      type: 'object',
      properties: {
        diagram: { type: 'string', description: 'Activity diagram id or name' },
        lanes: { type: 'array', items: { type: 'string' }, description: 'Swimlane names, left to right (optional)' },
        nodes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              key: { type: 'string', description: 'A short unique name used by flows' },
              kind: { type: 'string', enum: ['start', 'end', 'action', 'decision', 'bar', 'object'], description: 'action is the default' },
              label: { type: 'string', description: 'The action text; the question of a decision; the name of an object' },
              lane: { type: 'string' },
              vertical: { type: 'boolean', description: 'A bar standing up' },
              state: { type: 'string', description: "An object node's state" },
            },
            required: ['key'],
          },
        },
        flows: {
          type: 'array',
          items: {
            type: 'object',
            properties: { from: { type: 'string' }, to: { type: 'string' }, guard: { type: 'string', description: 'Condition on a branch of a decision, e.g. 在庫あり' } },
            required: ['from', 'to'],
          },
          description: 'Omit to join the nodes in the order given',
        },
      },
      required: ['diagram', 'nodes'],
    },
  },
  {
    name: 'state_apply',
    description:
      'Write a state machine diagram as a whole: its states and transitions (what you give becomes the diagram; matching states keep their memos). ' +
      'Use "[*]" as `from` for the start (initial) and as `to` for the end (final). A transition reads: trigger [guard] / action. A transition may go from a state to itself (self transition). States are laid out automatically; nested (composite) states are not supported.',
    input_schema: {
      type: 'object',
      properties: {
        diagram: { type: 'string', description: 'State diagram id or name' },
        states: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              kind: { type: 'string', enum: ['state', 'choice', 'fork', 'join'], description: 'choice: a branch by guards; fork / join: a bar that splits into parallel flows or waits for them all (give it a name such as "fork1" to refer to it)' },
              activities: { type: 'array', items: { type: 'string' }, description: 'Inside the state: "entry / ...", "do / ...", "exit / ..."' },
            },
            required: ['name'],
          },
        },
        transitions: {
          type: 'array',
          items: {
            type: 'object',
            properties: { from: { type: 'string' }, to: { type: 'string' }, trigger: { type: 'string', description: 'The event' }, guard: { type: 'string' }, action: { type: 'string' } },
            required: ['from', 'to'],
          },
        },
      },
      required: ['diagram', 'states', 'transitions'],
    },
  },
  {
    name: 'er_apply',
    description:
      'Add or change tables of an ER diagram. A table is found by its physical name (else its logical name); a table that is not found is added and placed in the diagram. ' +
      'When `columns` is given it is the full list of that table (columns not listed are removed; a column is found by its physical name and keeps its identity). ' +
      'When `foreign_keys` is given it is the full list of the keys of that table; the lines between tables are drawn from the keys. Give the key columns in the child table as well (add them to `columns`). ' +
      'Relations between tables are drawn with `relations`: a line with its multiplicity at each end (no key column is added). Use `foreign_keys` only when the person wants the key in the table. Ask the person which tables are related and with what multiplicity before drawing them.',
    input_schema: {
      type: 'object',
      properties: {
        diagram: { type: 'string', description: 'ER diagram id or name' },
        tables: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string', description: 'Logical name (e.g. 顧客)' },
              physical: { type: 'string', description: 'Physical name (e.g. customers)' },
              comment: { type: 'string' },
              columns: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    name: { type: 'string', description: 'Logical name' },
                    physical: { type: 'string' },
                    type: { type: 'string', description: 'e.g. BIGINT, VARCHAR, VARCHAR(100), DECIMAL(10,2), TIMESTAMP' },
                    length: { type: 'string' },
                    pk: { type: 'boolean' },
                    not_null: { type: 'boolean' },
                    unique: { type: 'boolean' },
                    identity: { type: 'boolean', description: 'Auto-numbered' },
                    default: { type: 'string', description: 'SQL expression' },
                    comment: { type: 'string' },
                  },
                  required: ['physical'],
                },
              },
              foreign_keys: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    columns: { type: 'array', items: { type: 'string' }, description: 'Physical names of columns of this table' },
                    ref_table: { type: 'string', description: 'Physical name of the parent table' },
                    ref_columns: { type: 'array', items: { type: 'string' }, description: 'Physical names in the parent table' },
                    on_delete: { type: 'string', enum: FK_ACTIONS.filter(Boolean) },
                  },
                  required: ['columns', 'ref_table', 'ref_columns'],
                },
              },
            },
            required: ['physical'],
          },
        },
        relations: {
          type: 'array',
          description: 'Relation lines between two tables of the diagram, with the multiplicity at each end. A line between the same two tables is updated, not doubled. `from_end` is the symbol on the `from` table (how many of `from` take part), `to_end` the one on the `to` table.',
          items: {
            type: 'object',
            properties: {
              from: { type: 'string', description: 'Physical (else logical) name of a table' },
              to: { type: 'string', description: 'Physical (else logical) name of a table' },
              from_end: { type: 'string', enum: ['one', 'zero-one', 'one-many', 'many'], description: 'one = exactly 1, zero-one = 0 or 1, one-many = 1 or more, many = 0 or more' },
              to_end: { type: 'string', enum: ['one', 'zero-one', 'one-many', 'many'] },
              label: { type: 'string', description: 'Optional words on the line (e.g. places)' },
            },
            required: ['from', 'to', 'from_end', 'to_end'],
          },
        },
        remove_relations: { type: 'array', items: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' } }, required: ['from', 'to'] }, description: 'Lines (without a key) to delete, by the two table names' },
        remove_tables: { type: 'array', items: { type: 'string' }, description: 'Physical or logical names of tables to delete from the project' },
      },
      required: ['diagram'],
    },
  },
  {
    name: 'class_apply',
    description:
      'Add or change classes and relations of a class diagram. A class is found by its name; one that is not found is added. The diagram is laid out again when a class was added. ' +
      'Attributes and operations are lines in UML text form, e.g. "- name: String", "+ total(): Money". Relations name the classes at both ends; the classes may be added in the same call.',
    input_schema: {
      type: 'object',
      properties: {
        diagram: { type: 'string', description: 'Class diagram id or name' },
        classes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              name: { type: 'string' },
              kind: { type: 'string', enum: ['class', 'abstract', 'interface', 'enum'] },
              stereotype: { type: 'string' },
              type_params: { type: 'string', description: 'Generics, e.g. "T, U"' },
              attributes: { type: 'array', items: { type: 'string' } },
              operations: { type: 'array', items: { type: 'string' } },
              note: { type: 'string', description: 'A short explanation of the class' },
            },
            required: ['name'],
          },
        },
        relations: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              from: { type: 'string', description: 'Class name' },
              to: { type: 'string', description: 'Class name' },
              type: {
                type: 'string',
                enum: ['association', 'directed', 'inheritance', 'realization', 'dependency', 'aggregation', 'composition'],
                description: 'inheritance and realization point from the child (from) to the parent (to); aggregation and composition: from is the whole',
              },
              label: { type: 'string' },
              from_mult: { type: 'string', description: 'e.g. 1, 0..1, 0..*, 1..*' },
              to_mult: { type: 'string' },
              from_role: { type: 'string' },
              to_role: { type: 'string' },
            },
            required: ['from', 'to'],
          },
        },
        remove_classes: { type: 'array', items: { type: 'string' } },
        remove_relations: { type: 'array', items: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' } }, required: ['from', 'to'] } },
      },
      required: ['diagram'],
    },
  },
]

const findDiagram = (p: Project, ref: unknown): Diagram | undefined => {
  const key = str(ref)
  return p.diagrams.find((d) => d.id === key) ?? p.diagrams.find((d) => d.name === key) ?? p.diagrams.find((d) => low(d.name) === low(key))
}

// The diagram for an AI to read: its code, the lists of its kind, the detailed design in Markdown and the memos.
const diagramText = (p: Project, d: Diagram): string => {
  const text = toAiMarkdown(p, 'both', { ids: [d.id], header: false })
  return text.length > MAX_READ ? text.slice(0, MAX_READ) + '\n… (cut)' : text
}

export const diagramCode = (p: Project, d: Diagram): string => {
  const f = modelOf(d.type)?.exports.find((x) => x.ext === '.puml') ?? modelOf(d.type)?.exports.find((x) => x.ext === '.mmd') ?? modelOf(d.type)?.exports[0]
  const text = f ? f.generate(p, d, 'both') : JSON.stringify(d)
  return text.length > MAX_READ ? text.slice(0, MAX_READ) + '\n… (cut)' : text
}

// ---------- ER ----------

const erColumn = (old: Column | undefined, c: Input): Column => {
  const type = str(c.type)
  const split = type ? splitType(type) : undefined
  const length = typeof c.length === 'string' ? c.length.trim() : split?.length
  return {
    ...(old ?? newColumn({ type: 'VARCHAR', length: '255' })),
    ...(old ? {} : {}),
    physicalName: str(c.physical),
    logicalName: c.name !== undefined ? str(c.name) : (old?.logicalName ?? ''),
    ...(split ? { type: split.type } : {}),
    ...(length !== undefined ? { length } : {}),
    ...(c.pk !== undefined ? { pk: c.pk === true, notNull: c.pk === true ? true : c.not_null === true } : c.not_null !== undefined ? { notNull: c.not_null === true } : {}),
    ...(c.unique !== undefined ? { unique: c.unique === true } : {}),
    ...(c.identity !== undefined ? { identity: c.identity === true } : {}),
    ...(c.default !== undefined ? { default: str(c.default) } : {}),
    ...(c.comment !== undefined ? { comment: str(c.comment) } : {}),
  }
}

const findTable = (entities: Entity[], t: Input) =>
  entities.find((e) => low(e.physicalName) === low(str(t.physical))) ?? (str(t.name) ? entities.find((e) => low(e.logicalName) === low(str(t.name))) : undefined)

function erApply(p: Project, input: Input): ToolResult {
  const d = findDiagram(p, input.diagram)
  if (!d || d.type !== 'er') return bad(p, 'no ER diagram with this id or name (use list_diagrams, or create_diagram with type "er")')
  let entities = [...p.entities]
  const placed = new Set((d as ErDiagram).placements.map((x) => x.entityId))
  const touched: string[] = []
  const added: string[] = []
  for (const t of list<Input>(input.tables)) {
    if (!str(t.physical)) return bad(p, 'every table needs a physical name')
    const found = findTable(entities, t)
    let e = found ?? { ...newEntity('table', entities.length + 1), columns: [], logicalName: '', physicalName: '' }
    e = {
      ...e,
      physicalName: str(t.physical),
      ...(t.name !== undefined ? { logicalName: str(t.name) } : found ? {} : { logicalName: str(t.name) || str(t.physical) }),
      ...(t.comment !== undefined ? { comment: str(t.comment) } : {}),
    }
    if (Array.isArray(t.columns)) {
      const cols: Column[] = []
      for (const c of t.columns as Input[]) {
        if (!str(c.physical)) return bad(p, `table ${e.physicalName}: every column needs a physical name`)
        cols.push(
          erColumn(
            e.columns.find((x) => low(x.physicalName) === low(str(c.physical))),
            c,
          ),
        )
      }
      e = { ...e, columns: cols }
    }
    if (Array.isArray(t.foreign_keys)) {
      const keys: ForeignKey[] = []
      for (const k of t.foreign_keys as Input[]) {
        const ids = list<string>(k.columns).map((n) => e.columns.find((c) => low(c.physicalName) === low(String(n)))?.id)
        if (!ids.length || ids.some((x) => !x)) return bad(p, `table ${e.physicalName}: a foreign key names a column that is not in the table (${list(k.columns).join(', ')}); add it to columns`)
        const refCols = list<string>(k.ref_columns).map(String)
        if (!str(k.ref_table) || refCols.length !== ids.length) return bad(p, `table ${e.physicalName}: a foreign key needs ref_table and as many ref_columns as columns`)
        const same = (e.foreignKeys ?? []).find((o) => low(o.ref.table) === low(str(k.ref_table)) && o.columns.length === ids.length && o.columns.every((id, i) => id === ids[i]))
        const onDelete = FK_ACTIONS.includes(str(k.on_delete) as FkAction) ? (str(k.on_delete) as FkAction) : ''
        keys.push(
          same
            ? { ...same, onDelete, ref: { ...same.ref, columns: refCols, columnIds: undefined } }
            : newForeignKey({ columns: ids as string[], ref: { schema: '', table: str(k.ref_table), columns: refCols }, onDelete }),
        )
      }
      const inKey = new Set(keys.flatMap((k) => k.columns))
      e = { ...e, foreignKeys: keys, columns: e.columns.map((c) => (c.fk === inKey.has(c.id) ? c : { ...c, fk: inKey.has(c.id) })) }
    }
    entities = found ? entities.map((x) => (x.id === found.id ? e : x)) : [...entities, e]
    ;(found ? touched : added).push(e.physicalName)
    placed.add(e.id)
  }
  let next: Project = { ...p, entities }
  const removed: string[] = []
  const gone = new Set<string>()
  for (const n of list<string>(input.remove_tables)) {
    const e = entities.find((x) => low(x.physicalName) === low(String(n))) ?? entities.find((x) => low(x.logicalName) === low(String(n)))
    if (e) (gone.add(e.id), removed.push(e.physicalName))
  }
  if (gone.size) next = removeEntities(next, gone)
  // New tables are placed in the diagram, in a grid below what is there.
  const target = next.diagrams.find((x) => x.id === d.id) as ErDiagram
  const have = new Set(target.placements.map((x) => x.entityId))
  const fresh = next.entities.filter((e) => placed.has(e.id) && !have.has(e.id))
  const top = target.placements.length ? Math.max(...target.placements.map((x) => x.y)) + 340 : 40
  const placements = [...target.placements, ...fresh.map((e, i) => ({ entityId: e.id, x: 40 + (i % 3) * 340, y: top + Math.floor(i / 3) * 360 }))]
  // A key may name its parent by the logical name (顧客) or another case: bring it to the physical name so that the line can be drawn.
  const mine = new Set([...touched, ...added].map((n) => low(n)))
  next = {
    ...next,
    entities: next.entities.map((e) =>
      mine.has(low(e.physicalName)) && e.foreignKeys?.length
        ? { ...e, foreignKeys: e.foreignKeys.map((k) => { const t = findTable(next.entities, { physical: k.ref.table, name: k.ref.table }); return t && t.physicalName !== k.ref.table ? { ...k, ref: { ...k.ref, table: t.physicalName } } : k }) }
        : e,
    ),
  }
  next = syncKeys({ ...next, diagrams: next.diagrams.map((x) => (x.id === d.id ? { ...target, placements } : x)) })
  // Keys of the tables written here that draw no line: say why, so that it is not reported as done.
  const warnings: string[] = []
  {
    const dg = next.diagrams.find((x) => x.id === d.id) as ErDiagram
    const here = new Set(dg.placements.map((x) => x.entityId))
    for (const e of next.entities) {
      if (!mine.has(low(e.physicalName))) continue
      for (const k of e.foreignKeys ?? []) {
        if (dg.relations.some((r) => r.fkId === k.id)) continue
        const parent = next.entities.find((x) => x.id === k.ref.entityId)
        warnings.push(`${e.physicalName} → ${k.ref.table}: no line drawn (${!parent ? `table "${k.ref.table}" does not exist: add it in tables with its physical name` : !here.has(parent.id) ? 'the parent table is not in this diagram' : 'unknown'})`)
      }
    }
  }
  // Relation lines with their multiplicity (no key column): a line between the same two tables is changed, else one is added.
  const END_KINDS_OK: EndKind[] = ['one', 'zero-one', 'one-many', 'many']
  const placedHere = new Set((next.diagrams.find((x) => x.id === d.id) as ErDiagram).placements.map((x) => x.entityId))
  const tableOf = (n: unknown) => {
    const e = findTable(next.entities, { physical: n, name: n })
    return e && placedHere.has(e.id) ? e : undefined
  }
  let relations = [...(next.diagrams.find((x) => x.id === d.id) as ErDiagram).relations]
  const lineBetween = (a: string, b: string) => relations.find((r) => (r.from === a && r.to === b) || (r.from === b && r.to === a))
  for (const r of list<Input>(input.remove_relations)) {
    const a = tableOf(r.from)
    const b = tableOf(r.to)
    if (a && b) relations = relations.filter((x) => x.fkId || !((x.from === a.id && x.to === b.id) || (x.from === b.id && x.to === a.id)))
  }
  const drawn: string[] = []
  for (const r of list<Input>(input.relations)) {
    const a = tableOf(r.from)
    const b = tableOf(r.to)
    if (!a || !b || a.id === b.id) return bad(p, `relation ${str(r.from)} → ${str(r.to)}: both ends must be different tables of this diagram (add them in tables first)`)
    const fromEnd = str(r.from_end) as EndKind
    const toEnd = str(r.to_end) as EndKind
    if (!END_KINDS_OK.includes(fromEnd) || !END_KINDS_OK.includes(toEnd)) return bad(p, `relation ${a.physicalName} → ${b.physicalName}: from_end and to_end are one, zero-one, one-many or many`)
    const old = lineBetween(a.id, b.id)
    // The ends are given for the direction the person named; an old line drawn the other way is turned round.
    const line = withEnds({ ...(old ?? { id: uid(), label: '', type: '1-n' as const }), from: a.id, to: b.id, ...(r.label !== undefined ? { label: str(r.label) } : {}) }, fromEnd, toEnd)
    relations = old ? relations.map((x) => (x.id === old.id ? { ...line, fkId: old.fkId } : x)) : [...relations, line]
    drawn.push(`${a.physicalName} ${fromEnd}-${toEnd} ${b.physicalName}`)
  }
  next = { ...next, diagrams: next.diagrams.map((x) => (x.id === d.id ? ({ ...(x as ErDiagram), relations } as ErDiagram) : x)) }
  const lines = next.diagrams.find((x) => x.id === d.id) as ErDiagram
  return { project: next, output: JSON.stringify({ ok: true, added, changed: touched, removed, relations_drawn: drawn, ...(warnings.length ? { warnings } : {}), tables_in_diagram: lines.placements.length, relation_lines: lines.relations.length }) }
}

// ---------- class ----------

const KINDS: ClassKind[] = ['class', 'abstract', 'interface', 'enum']
const RELS: ClassRelType[] = ['association', 'directed', 'inheritance', 'realization', 'dependency', 'aggregation', 'composition']

function classApply(p: Project, input: Input): ToolResult {
  const d = findDiagram(p, input.diagram)
  if (!d || d.type !== 'class') return bad(p, 'no class diagram with this id or name (use list_diagrams, or create_diagram with type "class")')
  let cd = d as ClassDiagram
  const added: string[] = []
  const changed: string[] = []
  for (const c of list<Input>(input.classes)) {
    const name = str(c.name)
    if (!name) return bad(p, 'every class needs a name')
    const old = cd.classes.find((x) => x.name === name) ?? cd.classes.find((x) => low(x.name) === low(name))
    const kind = KINDS.includes(c.kind) ? (c.kind as ClassKind) : (old?.kind ?? 'class')
    const base = old ?? newClassBox(cd.classes.length + 1, kind, 0, 0)
    const box = {
      ...base,
      name,
      kind,
      ...(c.stereotype !== undefined ? { stereotype: str(c.stereotype) } : {}),
      ...(c.type_params !== undefined ? { typeParams: str(c.type_params) } : {}),
      ...(c.attributes !== undefined ? { attributes: lines(c.attributes) } : {}),
      ...(c.operations !== undefined ? { operations: lines(c.operations) } : {}),
      ...(c.note !== undefined ? { detail: str(c.note) } : {}),
    }
    cd = { ...cd, classes: old ? cd.classes.map((x) => (x.id === old.id ? box : x)) : [...cd.classes, box] }
    ;(old ? changed : added).push(name)
  }
  const byName = (n: unknown) => cd.classes.find((c) => c.name === str(n)) ?? cd.classes.find((c) => low(c.name) === low(str(n)))
  for (const name of list<string>(input.remove_classes)) {
    const c = byName(name)
    if (!c) continue
    cd = { ...cd, classes: cd.classes.filter((x) => x.id !== c.id), relations: cd.relations.filter((r) => r.from !== c.id && r.to !== c.id && r.via !== c.id) }
  }
  for (const r of list<Input>(input.remove_relations)) {
    const a = byName(r.from)
    const b = byName(r.to)
    if (a && b) cd = { ...cd, relations: cd.relations.filter((x) => !(x.from === a.id && x.to === b.id)) }
  }
  for (const r of list<Input>(input.relations)) {
    const a = byName(r.from)
    const b = byName(r.to)
    if (!a || !b) return bad(p, `relation ${str(r.from)} → ${str(r.to)}: a class of this name is not in the diagram (add it in classes)`)
    const type = RELS.includes(r.type) ? (r.type as ClassRelType) : 'association'
    const old = cd.relations.find((x) => x.from === a.id && x.to === b.id && x.type === type)
    const rel = {
      ...(old ?? newRelation(a.id, b.id, type)),
      ...(r.label !== undefined ? { label: str(r.label) } : {}),
      ...(r.from_mult !== undefined ? { fromMult: str(r.from_mult) } : {}),
      ...(r.to_mult !== undefined ? { toMult: str(r.to_mult) } : {}),
      ...(r.from_role !== undefined ? { fromRole: str(r.from_role) } : {}),
      ...(r.to_role !== undefined ? { toRole: str(r.to_role) } : {}),
    }
    cd = { ...cd, relations: old ? cd.relations.map((x) => (x.id === old.id ? rel : x)) : [...cd.relations, rel] }
  }
  if (added.length) cd = layoutClasses(cd)
  return {
    project: { ...p, diagrams: p.diagrams.map((x) => (x.id === d.id ? cd : x)) },
    output: JSON.stringify({ ok: true, added, changed, classes_in_diagram: cd.classes.length, relations_in_diagram: cd.relations.length }),
  }
}

// A plugin written for the person: checked here (the same checks as installing a file), installed only when they press the button.
export function pluginFromProposal(input: Input): PluginPackage {
  const code = typeof input.code === 'string' ? input.code : ''
  if (!/\bfunction\s+run\s*\(|\brun\s*=\s*(async\s*)?(function|\()/.test(code)) throw new Error('the code must define a global function run(input)')
  try {
    new Function(code)
  } catch (e) {
    if (e instanceof SyntaxError) throw new Error(`the code has a syntax error: ${e.message}`)
  }
  return parsePackage({
    id: str(input.id),
    name: str(input.name),
    version: '1.0.0',
    apiVersion: 1,
    description: str(input.description) || undefined,
    author: 'AI',
    permissions: [],
    contributes: [{ target: str(input.target), id: 'run', label: str(input.label), ...(str(input.accept) ? { file: { accept: str(input.accept) } } : {}) }],
    code,
  })
}

// ---------- entry point ----------

// A diagram that was empty before the call (a new one) is put in order when the call is done; one that already had boxes keeps the positions a person may have set.
function tidyIfNew(before: Project, input: Input, done: ToolResult): ToolResult {
  if (done.isError) return done
  const d0 = findDiagram(before, input.diagram)
  if (!d0 || (d0.type !== 'er' && d0.type !== 'usecase')) return done
  if ((d0.type === 'er' ? (d0 as ErDiagram).placements.length : (d0 as UcDiagram).ucPlacements.length) > 0) return done
  const d1 = done.project.diagrams.find((x) => x.id === d0.id)
  if (!d1 || (d1.type !== 'er' && d1.type !== 'usecase')) return done
  const next = tidierOf(d1.type)!.run(done.project, d1)
  let out = done.output
  try {
    out = JSON.stringify({ ...JSON.parse(done.output), laid_out: true })
  } catch {
    /* an error text stays as it is */
  }
  return { project: { ...done.project, diagrams: done.project.diagrams.map((x) => (x.id === d0.id ? next : x)) }, output: out }
}

export function runTool(p: Project, name: string, input: Input): ToolResult {
  try {
    switch (name) {
      case 'list_diagrams':
        return { project: p, output: JSON.stringify(p.diagrams.map((d) => ({ id: d.id, type: d.type, name: d.name, summary: modelOf(d.type)?.summarize(d) ?? '' }))) }
      case 'read_diagram': {
        const d = findDiagram(p, input.diagram)
        return d ? { project: p, output: diagramText(p, d) } : bad(p, 'no diagram with this id or name')
      }
      case 'project_index':
        return { project: p, output: projectIndex(p) }
      case 'list_tasks':
        return { project: p, output: listTasks(p) }
      case 'plan_tasks':
        return planTasks(p, input)
      case 'search_design': {
        const limit = typeof input.limit === 'number' && input.limit > 0 ? Math.min(Math.floor(input.limit), 100) : 20
        const types = Array.isArray(input.types) ? input.types.filter((t: unknown): t is string => typeof t === 'string') : undefined
        return { project: p, output: searchDesign(p, str(input.query), limit, types) }
      }
      case 'read_object': {
        const r = readObject(p, str(input.diagram), str(input.object))
        if ('error' in r) return bad(p, r.error)
        return { project: p, output: r.text.length > MAX_READ ? r.text.slice(0, MAX_READ) + '\n… (cut)' : r.text }
      }
      case 'read_project': {
        const refs = Array.isArray(input.diagrams) ? (input.diagrams as unknown[]) : []
        const picked = refs.map((r) => findDiagram(p, r))
        if (picked.some((d) => !d)) return bad(p, 'no diagram with this id or name: ' + refs.filter((_, i) => !picked[i]).join(', '))
        const ids = refs.length ? picked.map((d) => d!.id) : undefined
        const rules = p.rules?.trim()
        const head = [PURPOSE[str(input.purpose)] ?? '', rules ? `Design rules of the project (follow them):\n${rules}` : ''].filter(Boolean).join('\n\n')
        const text = (head ? head + '\n\n' : '') + toAiMarkdown(p, 'both', { ids, docs: input.docs !== false })
        return { project: p, output: text.length > MAX_PROJECT ? text.slice(0, MAX_PROJECT) + '\n… (cut; read the rest with `diagrams`)' : text }
      }
      case 'set_doc': {
        const d = findDiagram(p, input.diagram)
        if (!d) return bad(p, 'no diagram with this id or name')
        if (typeof input.markdown !== 'string') return bad(p, 'markdown is required (empty to clear)')
        const name = str(input.object)
        let id = DIAGRAM_DOC
        if (name) {
          const hit = elementsOf(d).find((e) => low(e.name) === low(name)) ?? p.entities?.find((e) => low(e.physicalName) === low(name) || low(e.logicalName) === low(name))
          if (!hit) return bad(p, `no object named "${name}" in this diagram`)
          id = hit.id
        }
        const next = withDoc(d, id, input.markdown)
        return { project: { ...p, diagrams: p.diagrams.map((x) => (x.id === d.id ? next : x)) }, output: JSON.stringify({ ok: true, diagram: d.name, object: name || '(diagram)', cleared: !input.markdown.trim() }) }
      }
      case 'create_diagram': {
        const type = WRITABLE.includes(input.type) ? (input.type as string) : ''
        if (!type) return bad(p, 'type is one of ' + WRITABLE.join(', '))
        const d = modelOf(type)!.create(str(input.name) || modelOf(type)!.label)
        return { project: { ...p, diagrams: [...p.diagrams, d] }, output: JSON.stringify({ ok: true, id: d.id, name: d.name }) }
      }
      case 'propose_plugin': {
        const pkg = pluginFromProposal(input)
        return {
          project: p,
          output: JSON.stringify({ ok: true, proposed: pkg.id, note: 'Shown to the person with the code; they install it with one button. Tell them where the button will appear and how to use it.' }),
        }
      }
      case 'tidy_diagram': {
        const d = findDiagram(p, input.diagram)
        if (!d) return bad(p, 'no diagram with this id or name')
        // The same list the header's tidy button uses (diagrams/tidyKinds).
        const t = tidierOf(d.type)
        if (!t) return bad(p, 'this kind of diagram cannot be put in order (ER, use case, class, state, deployment, component, mind map, activity and the box kinds can; sequence and timing diagrams run along time)')
        const o = {
          ...(['LR', 'TB', 'RL', 'BT'].includes(input.direction) ? { dir: input.direction } : {}),
          ...(input.spacing === 'narrow' ? { gap: 0.6 } : input.spacing === 'wide' ? { gap: 1.6 } : {}),
          ...(input.sides === 'right' ? { sides: 'right' as const } : {}),
        }
        const next = t.run(p, d, o)
        return { project: { ...p, diagrams: p.diagrams.map((x) => (x.id === d.id ? next : x)) }, output: JSON.stringify({ ok: true, diagram: d.name, moved: t.count(next) }) }
      }
      case 'deployment_apply': {
        const d = findDiagram(p, input.diagram)
        if (!d) return bad(p, 'no diagram with this id or name')
        if (d.type !== 'deployment') return bad(p, 'this is not a deployment diagram')
        return deploymentApply(p, d as DeploymentDiagram, input)
      }
      case 'mindmap_apply': {
        const d = findDiagram(p, input.diagram)
        if (!d) return bad(p, 'no diagram with this id or name')
        return d.type === 'mindmap' ? mindmapApply(p, d as MindmapDiagram, input) : bad(p, 'this is not a mind map')
      }
      case 'gitgraph_apply': {
        const d = findDiagram(p, input.diagram)
        if (!d) return bad(p, 'no diagram with this id or name')
        return d.type === 'gitgraph' ? gitgraphApply(p, d as BoxDiagram, input) : bad(p, 'this is not a branch history diagram')
      }
      case 'component_apply':
      case 'box_apply':
      case 'timing_apply': {
        const d = findDiagram(p, input.diagram)
        if (!d) return bad(p, 'no diagram with this id or name')
        if (name === 'component_apply') return d.type === 'component' ? componentApply(p, d as ComponentDiagram, input) : bad(p, 'this is not a component diagram')
        if (name === 'timing_apply') return d.type === 'timing' ? timingApply(p, d as TimingDiagram, input) : bad(p, 'this is not a timing diagram')
        return boxConfigOf(d.type) ? boxApply(p, d as BoxDiagram, input) : bad(p, `box_apply does not write a ${d.type} diagram (see its description for the kinds)`)
      }
      case 'er_apply':
        return tidyIfNew(p, input, erApply(p, input))
      case 'sequence_apply':
        return sequenceApply(p, input)
      case 'usecase_apply':
        return tidyIfNew(p, input, usecaseApply(p, input))
      case 'activity_apply':
        return activityApply(p, input)
      case 'state_apply':
        return stateApply(p, input)
      case 'class_apply':
        return classApply(p, input)
      default:
        return bad(p, `unknown tool: ${name}`)
    }
  } catch (e) {
    return bad(p, e instanceof Error ? e.message : String(e))
  }
}

// The Chrome extension has no plugins (they need a sandbox the extension pages do not allow).
export const toolsFor = () => TOOLS.filter((t) => !(t.name === 'propose_plugin' && import.meta.env?.VITE_EXTENSION))
