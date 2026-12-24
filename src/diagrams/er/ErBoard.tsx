import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { forText, stepIndex, useBoardKeys } from '../../board/keys'
import { useItemKeys } from '../../board/itemKeys'
import { ReactFlow, ReactFlowProvider, useReactFlow, type Connection, type EdgeChange, type NodeChange } from '@xyflow/react'
import { edgeTypes, nodeTypes, type End, type EntityRFNode, type NoteLinkEdge, type RelationRFEdge } from './flow'
import {
  sequenceOfDefault,
  cloneEntity,
  withoutColumn,
  isIdentifying,
  putForeignKey,
  removeForeignKeys,
  END_KINDS,
  endKinds,
  freeSpot,
  names,
  newColumn,
  newEntity,
  removeEntities,
  withEnds,
} from './model'
import { copyText, uid } from '../../util'
import { ColumnBubble, TableBubble } from './Panels'
import { RelationBubble } from './RelationBubble'
import { moveNotes, newLinkNote, newNote, noteIdOf, noteNode, noteNodeId, NoteBubble, pruneNotes, useNoteActions, type NoteRFNode } from '../../board/notes'
import { NoteTextProvider } from '../../board/noteText'
import { hasModifier, selectionFlowProps, useSelectMode, useTwoFingerNavigation } from '../../board/selection'
import { boxAt, snap, splitNodeChanges, useBoardApi, useDiagramEdit, useDropTarget, useGroupSelection, useMeasured, usePaneTap, useQuick, useStage, type QuickAt } from '../../board/useBoard'
import { FLOW_DEFAULTS, FlowBackdrop } from '../../board/flowDefaults'
import { IconBar, type IconItem } from '../../board/IconBar'
import { HOLD_ICONS, HoldBar, PaneHoldBar, useHold } from '../../board/hold'
import { useAlignItems } from '../../board/align'
import { QuickBar } from './QuickBar'
import { FkBubble } from './FkBubble'
import { TablePicker } from './Search'
import { AddButton, emptyHint, FindButton } from '../../board/ItemPicker'
import { buildInput } from '../../plugins/convert'
import { usePlugins } from '../../plugins/PluginProvider'
import type { TidyOptions } from '../tidy'
import { TIDIERS } from '../tidyKinds'
import type { Column, EndKind, Entity, EntityKind, ErDiagram, ForeignKey, LineShape, Relation } from '../../types'
import { withBend } from '../../board/BendHandle'
import { LINE_SHAPES, SHAPE_ICON, SHAPE_LABEL } from '../../board/linePath'
import type { BoardProps } from '../types'
import { tr } from '../../i18n'

type Selection = { kind: 'entity' | 'relation'; id: string } | null
type Quick = QuickAt<'entity' | 'column' | 'relation' | 'pane' | 'group' | 'note' | 'notelink'>
type EndMenu = { relationId: string; end: End; x: number; y: number } | null
const PLUGIN_ICON = 'M10 4a2 2 0 114 0v2h4v4h2a2 2 0 110 4h-2v4h-4v-2a2 2 0 10-4 0v2H6v-4H4a2 2 0 110-4h2V6h4z'

// From this many tables a diagram draws only what is on the screen; from LARGE_FROM it is not fitted whole when it is opened (a phone cannot hold every table at once).
const VISIBLE_ONLY_FROM = 30
const LARGE_FROM = 60
const many = (d?: ErDiagram) => (d?.placements.length ?? 0) >= LARGE_FROM

function ErBoardInner({ project, diagram, commit, live, checkpoint, prefs, viewports, apiRef }: BoardProps<ErDiagram>) {
  useSelectMode(prefs.selectMode)
  useTwoFingerNavigation(prefs.selectMode)
  const { display, showNotNull, copyMode, fingerPan } = prefs
  const diagramId = diagram.id
  const [sel, setSel] = useState<Selection>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const stage = useStage(wrap)
  const { quick, setQuick, openAt, openAbove, openOver, openMiddle, middle } = useQuick<NonNullable<Quick>['kind']>(stage)
  // Several tables / memos selected at once (Shift+click, Shift+drag box). Empty when at most one table is selected.
  const { group, setGroup, applyChanges } = useGroupSelection(sel?.kind === 'entity' ? sel.id : null, sel, {
    show: () => showGroupBar(),
    hide: () => setQuick((q) => (q?.kind === 'group' ? null : q)),
  })
  const [dims, measure] = useMeasured()
  const dropTarget = useDropTarget('.react-flow__node-entity')
  // For callbacks created once (useCallback with no dependencies).
  const stageRef = useRef(stage)
  useEffect(() => {
    stageRef.current = stage
  })
  const latest = useRef(project)
  const clip = useRef<string | null>(null)
  // A copied column, pasted into another table with Ctrl+V or the paste icon.
  const [colClip, setColClip] = useState<Column | null>(null)
  const colClipRef = useRef<Column | null>(null)
  const quickAt = useRef(0)
  // A press held on an object opens its own bar (deleting it for good); on the empty pane, the bar of the diagram itself.
  const { hold, setHold, openOn, handlers: held } = useHold(stage.point)
  useEffect(() => {
    if (hold) setQuick(null)
  }, [hold, setQuick])
  // Finger / pen taps on empty canvas: the browser does not always send a click for them, so the tap is detected from pointer events.
  const [pointerKind, setPointerKind] = useState<string>('mouse')
  const locked = fingerPan && pointerKind === 'touch'
  const [endMenu, setEndMenu] = useState<EndMenu>(null)
  const [labelEdit, setLabelEdit] = useState<string | null>(null)
  const plugins = usePlugins()
  // The single memo that is selected (shows its connection dots).
  const [noteSel, setNoteSel] = useState<string | null>(null)
  // Table picker opened from the empty-space menu; remembers where the table should land.
  // Foreign key editor: the child table, plus the column / parent it starts from or the key being edited.
  const [fkEdit, setFkEdit] = useState<{ childId: string; columnId?: string; parentId?: string; fkId?: string } | null>(null)
  const [picker, setPicker] = useState<{ x: number; y: number } | null>(null)
  const [toast, setToast] = useState('')
  const toastTimer = useRef<number>(0)
  const onCopy = useCallback(async (text: string) => {
    const ok = await copyText(text)
    setToast(ok ? tr('コピーしました: {text}', { text: text.length > 40 ? `${text.slice(0, 40)}…` : text }) : tr('コピーできませんでした'))
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 1800)
  }, [])
  const [colSel, setColSel] = useState<{ entityId: string; columnId: string } | null>(null)
  const [tableEdit, setTableEdit] = useState<{ entityId: string } | null>(null)
  const [colEdit, setColEdit] = useState<{ entityId: string; columnId: string; x: number; y: number } | null>(null)
  const { flowToScreenPosition, fitView, setViewport } = useReactFlow()

  useEffect(() => {
    latest.current = project
  }, [project])

  // The board is remounted per diagram, so this runs once: restore the last view or fit the content.
  useEffect(() => {
    const t = setTimeout(() => {
      const vp = viewports.current[diagramId]
      if (vp) setViewport(vp)
      else if (many(diagram)) {
        // A very large diagram is not shown whole at first (every table would be drawn at once): its top left corner is, and the whole comes with "fit".
        const ps = diagram?.placements ?? []
        const zoom = 0.6
        setViewport({ x: 40 - Math.min(...ps.map((q) => q.x)) * zoom, y: 40 - Math.min(...ps.map((q) => q.y)) * zoom, zoom })
      } else fitView({ padding: 0.25, maxZoom: 1 })
    }, 120)
    return () => clearTimeout(t)
    // eslint-disable-next-line
  }, [])

  const { edit: editDiagram, editLive } = useDiagramEdit(diagram, commit, live)
  const noteActions = useNoteActions(editDiagram)
  const onReconnect = useCallback(
    (relationId: string, end: End, entityId: string) => {
      if (!entityId) {
        flash(tr('つなぎ先のテーブルの上で離してください'))
        return
      }
      const rel = latest.current.diagrams.flatMap((d) => (d.type === 'er' && d.id === diagramId ? d.relations : [])).find((r) => r.id === relationId)
      if (rel && (end === 'from' ? rel.to : rel.from) === entityId) {
        flash(tr('同じテーブルどうしはつなげません'))
        return
      }
      if (latest.current.diagrams.some((d) => d.type === 'er' && d.id === diagramId && d.relations.some((r) => r.id === relationId && r.fkId))) {
        flash(tr('FKの線は付け替えられません。線を選んでFKを編集してください'))
        return
      }
      editDiagram((d) => ({ ...d, relations: d.relations.map((r) => (r.id === relationId ? { ...r, [end]: entityId } : r)) }))
    },
    // eslint-disable-next-line
    [editDiagram, diagramId],
  )
  const onMoveColumn = useCallback(
    (entityId: string, columnId: string, targetId: string) =>
      commit((p) => ({
        ...p,
        entities: p.entities.map((e) => {
          const from = e.columns.findIndex((c) => c.id === columnId)
          const to = e.columns.findIndex((c) => c.id === targetId)
          if (e.id !== entityId || from < 0 || to < 0 || from === to) return e
          const cols = [...e.columns]
          cols.splice(to, 0, cols.splice(from, 1)[0])
          return { ...e, columns: cols }
        }),
      })),
    [commit],
  )
  // Removes a column and selects the next one (or the one above when it was last).
  const copyColumn = (entityId: string, columnId: string) => {
    const c = latest.current.entities.find((e) => e.id === entityId)?.columns.find((x) => x.id === columnId)
    if (!c) return
    colClipRef.current = c
    clip.current = null
    setColClip(c)
    setToast(tr('カラムをコピーしました: {n}', { n: c.physicalName || c.logicalName }))
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 1800)
  }
  // Adds a copy of the copied column to a table: right after the selected column, otherwise at the end.
  const pasteColumn = (entityId: string) => {
    const src = colClipRef.current
    const ent = latest.current.entities.find((e) => e.id === entityId)
    if (!src || !ent) return false
    const col: Column = { ...src, id: uid(), fk: false }
    const at = colSel?.entityId === entityId ? ent.columns.findIndex((c) => c.id === colSel.columnId) : -1
    commit((p) => ({
      ...p,
      entities: p.entities.map((e) => {
        if (e.id !== entityId) return e
        const cols = [...e.columns]
        cols.splice(at >= 0 ? at + 1 : cols.length, 0, col)
        return { ...e, columns: cols }
      }),
      diagrams: p.diagrams.map((d) => (d.type === 'er' && d.id === diagram?.id ? { ...d, placements: d.placements.map((pl) => (pl.entityId === entityId ? { ...pl, pkOnly: false } : pl)) } : d)),
    }))
    setSel({ kind: 'entity', id: entityId })
    setColSel({ entityId, columnId: col.id })
    setQuick(null)
    return true
  }
  const pasteColRef = useRef(pasteColumn)
  const flash = (text: string, ms = 2200) => {
    setToast(text)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), ms)
  }
  const applyForeignKey = (childId: string, fk: ForeignKey, fresh: Column[]) => {
    commit((p) => putForeignKey(p, childId, fk, fresh))
    setFkEdit(null)
    flash(tr('FKを設定しました: {table}({n})', { table: fk.ref.table, n: fk.ref.columns.join(', ') }))
  }
  // Drops a key but keeps its lines (in every diagram) as plain relations.
  const keyToRelation = (fkId: string) => {
    commit((p) => {
      const q = removeForeignKeys(p, new Set([fkId]))
      return {
        ...q,
        diagrams: q.diagrams.map((d) =>
          d.type === 'er' && d.relations.some((r) => r.fkId === fkId) ? { ...d, relations: d.relations.map((r) => (r.fkId === fkId ? { ...r, fkId: undefined } : r)) } : d,
        ),
      }
    })
    flash(tr('FKを解除しました(線は「関係」として残ります)'))
  }
  const removeFk = (fkId: string) => {
    commit((p) => removeForeignKeys(p, new Set([fkId])))
    setFkEdit(null)
    flash(tr('FKを解除しました(線も消えます)'))
  }

  const removeColumn = (entityId: string, columnId: string) => {
    const ent = latest.current.entities.find((e) => e.id === entityId)
    const pkOnly = diagram?.placements.find((pl) => pl.entityId === entityId)?.pkOnly
    const rows = (pkOnly ? ent?.columns.filter((c) => c.pk) : ent?.columns) ?? []
    const i = rows.findIndex((c) => c.id === columnId)
    const next = rows[i + 1] ?? rows[i - 1]
    commit((p) => ({ ...p, entities: p.entities.map((e) => (e.id === entityId ? withoutColumn(e, columnId) : e)) }))
    setColSel(next ? { entityId, columnId: next.id } : null)
    setColEdit(null)
  }
  // Previous / next column among the rows currently shown for the table (respects PK-only mode).
  const shownRows = (entityId: string, columnId: string) => {
    const ent = project.entities.find((x) => x.id === entityId)
    const pkOnly = diagram.placements.find((pl) => pl.entityId === entityId)?.pkOnly
    const rows = (pkOnly ? ent?.columns.filter((c) => c.pk) : ent?.columns) ?? []
    const i = rows.findIndex((c) => c.id === columnId)
    return { prev: i > 0 ? rows[i - 1].id : null, next: i >= 0 && i < rows.length - 1 ? rows[i + 1].id : null }
  }
  const colClicked = useRef(false)
  const onColumn = useCallback((entityId: string, columnId: string, dbl: boolean, cx: number, cy: number) => {
    colClicked.current = !dbl
    setColSel({ entityId, columnId })
    if (!dbl) return
    setTableEdit(null)
    setQuick(null)
    const at = stageRef.current.point(cx, cy)
    setColEdit({ entityId, columnId, x: at.x + 12, y: at.y + 16 })
  }, [])
  // An open column bubble follows the selected column (a click on another row, in this table or another one); a column of another table moves it under that row.
  useEffect(() => {
    if (!colEdit || !colSel || (colSel.entityId === colEdit.entityId && colSel.columnId === colEdit.columnId)) return
    if (colSel.entityId === colEdit.entityId) return setColEdit({ ...colEdit, columnId: colSel.columnId })
    const row = document.querySelector(`[data-col="${colSel.columnId}"]`)?.getBoundingClientRect()
    setColEdit({ ...colSel, ...(row ? stageRef.current.point(row.left, row.bottom + 6) : { x: colEdit.x, y: colEdit.y }) })
  }, [colSel, colEdit])
  // An open table bubble follows the selected table in the same way.
  useEffect(() => {
    if (tableEdit && sel?.kind === 'entity' && sel.id !== tableEdit.entityId) setTableEdit({ entityId: sel.id })
  }, [sel, tableEdit])
  // An end of a line is being dragged: the icons over the line would only be in the way.
  const onGrab = useCallback(() => setQuick(null), [])
  const onEndMenuOpen = useCallback((relationId: string, end: End, x: number, y: number) => setEndMenu({ relationId, end, x, y }), [])

  const entMap = useMemo(() => new Map(project.entities.map((e) => [e.id, e])), [project.entities])

  const nodes = useMemo<EntityRFNode[]>(
    () =>
      (diagram?.placements ?? []).flatMap((pl) => {
        const e = entMap.get(pl.entityId)
        if (!e) return []
        return [
          {
            id: e.id,
            type: 'entity' as const,
            position: { x: pl.x, y: pl.y },
            data: { entity: e, placement: pl, display, showNotNull, copyMode, onCopy, selectedColumnId: colSel?.entityId === e.id ? colSel.columnId : null, onColumn, onMoveColumn },
            selected: (sel?.kind === 'entity' && sel.id === e.id) || group.has(e.id),
            measured: dims[e.id],
          },
        ]
      }),
    [diagram?.placements, entMap, display, showNotNull, copyMode, onCopy, sel, group, dims, colSel, onColumn, onMoveColumn],
  )
  const noteNodes = useMemo<NoteRFNode[]>(
    () =>
      (diagram?.notes ?? []).map((n) =>
        noteNode(n, { selected: group.has(noteNodeId(n.id)) || noteSel === n.id, actions: noteActions, onResizeStart: checkpoint, handleClass: 'ent-handle', measured: dims[noteNodeId(n.id)] }),
      ),
    [diagram?.notes, group, noteSel, dims, noteActions, checkpoint],
  )
  const allNodes = useMemo(() => [...nodes, ...noteNodes], [nodes, noteNodes])
  const slots = useMemo(() => {
    const per = new Map<string, string[]>()
    for (const r of diagram?.relations ?? []) {
      per.set(r.from, [...(per.get(r.from) ?? []), `${r.id}:from`])
      per.set(r.to, [...(per.get(r.to) ?? []), `${r.id}:to`])
    }
    const off = new Map<string, number>()
    for (const list of per.values()) list.forEach((k, i) => off.set(k, (i - (list.length - 1) / 2) * 16))
    return off
  }, [diagram?.relations])

  // Foreign key of each line, to draw non-identifying ones dashed.
  const keyOf = useMemo(() => {
    const m = new Map<string, { child: Entity; fk: ForeignKey }>()
    for (const e of project.entities) for (const fk of e.foreignKeys ?? []) m.set(fk.id, { child: e, fk })
    return m
  }, [project.entities])
  const edges = useMemo<RelationRFEdge[]>(() => {
    const placed = new Set(diagram?.placements.map((p) => p.entityId))
    const rel: RelationRFEdge[] = (diagram?.relations ?? [])
      .filter((r) => placed.has(r.from) && placed.has(r.to))
      .map((r) => ({
        id: r.id,
        source: r.from,
        target: r.to,
        type: 'relation' as const,
        data: {
          relation: r,
          dashed: !!r.fkId && !!keyOf.get(r.fkId) && !isIdentifying(keyOf.get(r.fkId)!.child, keyOf.get(r.fkId)!.fk),
          so: slots.get(`${r.id}:from`) ?? 0,
          to: slots.get(`${r.id}:to`) ?? 0,
          onReconnect,
          onEndMenu: onEndMenuOpen,
          onGrab,
          onBend: (shape: LineShape, v: number | undefined) => editDiagram((d) => ({ ...d, relations: d.relations.map((x) => (x.id === r.id ? withBend(x, shape, v) : x)) }), `bend:${r.id}`),
        },
        selected: sel?.kind === 'relation' && sel.id === r.id,
      }))
    // A column drawing from a sequence is shown as a dashed line from the sequence; it is derived, not stored.
    const seqs = project.entities.filter((e) => e.kind === 'sequence' && placed.has(e.id))
    const uses: RelationRFEdge[] = []
    if (seqs.length)
      for (const e of project.entities) {
        if (!placed.has(e.id) || e.kind === 'sequence') continue
        for (const q of new Set(e.columns.flatMap((c) => sequenceOfDefault(seqs, c.default) ?? []))) {
          const rel: Relation = { id: `use:${q.id}:${e.id}`, from: q.id, to: e.id, type: '1-n', fromKind: 'one', toKind: 'many', label: '' }
          uses.push({
            id: rel.id,
            source: q.id,
            target: e.id,
            type: 'relation' as const,
            selectable: false,
            deletable: false,
            focusable: false,
            reconnectable: false,
            data: { relation: rel, dashed: true, so: 0, to: 0, onReconnect, onEndMenu: onEndMenuOpen, onGrab },
          })
        }
      }
    return [...rel, ...uses]
  }, [diagram?.placements, diagram?.relations, slots, sel, onReconnect, onEndMenuOpen, keyOf, project.entities, editDiagram])
  const noteLinks = useMemo<NoteLinkEdge[]>(() => {
    const placed = new Set(diagram?.placements.map((p) => p.entityId))
    return (diagram?.notes ?? []).flatMap((n): NoteLinkEdge[] => {
      return n.targets.flatMap((t): NoteLinkEdge[] => {
        const base = { id: `nl:${n.id}:${t}`, source: noteNodeId(n.id), type: 'noteLink' as const, focusable: false, deletable: false }
        if (placed.has(t)) return [{ ...base, target: t, data: { kind: 'entity' as const, noteId: n.id, targetId: t } }]
        const r = diagram?.relations.find((x) => x.id === t)
        if (!r || !placed.has(r.from) || !placed.has(r.to)) return []
        return [{ ...base, target: r.from, data: { kind: 'relation' as const, noteId: n.id, targetId: t, relTo: r.to, so: slots.get(`${r.id}:from`) ?? 0, to: slots.get(`${r.id}:to`) ?? 0 } }]
      })
    })
  }, [diagram?.notes, diagram?.placements, diagram?.relations, slots])
  const allEdges = useMemo(() => [...edges, ...noteLinks], [edges, noteLinks])

  const onNodesChange = useCallback(
    (changes: NodeChange<EntityRFNode | NoteRFNode>[]) => {
      const { moves, sizes, measured, removed } = splitNodeChanges(changes as NodeChange[])
      // Selection: a single table stays in `sel`; two or more (tables and memos) become the group.
      const next = applyChanges(changes as NodeChange[])
      if (next) {
        if (next.size >= 2) {
          setGroup(next)
          setSel(null)
          setColSel(null)
          setColEdit(null)
          setTableEdit(null)
          setQuick(null)
        } else {
          setGroup(new Set())
          const only = [...next][0]
          setSel(only && !only.startsWith('note:') ? { kind: 'entity', id: only } : null)
        }
      }
      if (moves.size || sizes.size)
        editLive((d) => ({
          ...d,
          placements: d.placements.map((pl) => {
            const m = moves.get(pl.entityId)
            return m ? { ...pl, x: m.x, y: m.y } : pl
          }),
          notes: moveNotes(d.notes, moves, sizes),
        }))
      if (removed.size) {
        editDiagram((d) => ({
          ...d,
          placements: d.placements.filter((pl) => !removed.has(pl.entityId)),
          relations: d.relations.filter((r) => !removed.has(r.from) && !removed.has(r.to)),
          notes: pruneNotes(
            d.notes.filter((n) => !removed.has(`note:${n.id}`)),
            removed,
          ),
        }))
        setSel(null)
        setGroup(new Set())
      }
      measure(measured)
    },
    [editLive, editDiagram, applyChanges, setGroup, measure],
  )

  const onEdgesChange = useCallback(
    (changes: EdgeChange<RelationRFEdge | NoteLinkEdge>[]) => {
      const removed = new Set(changes.filter((c) => c.type === 'remove').map((c) => c.id))
      if (removed.size) {
        // Deleting a line that draws a foreign key removes the key too.
        const keys = new Set((diagram?.relations ?? []).filter((r) => removed.has(r.id) && r.fkId).map((r) => r.fkId!))
        commit((p) => {
          const q = keys.size ? removeForeignKeys(p, keys) : p
          return { ...q, diagrams: q.diagrams.map((d) => (d.id === diagramId && d.type === 'er' ? { ...d, relations: d.relations.filter((r) => !removed.has(r.id)) } : d)) }
        })
        if (keys.size) flash(tr('FKも解除しました'))
        setSel(null)
      }
    },
    // eslint-disable-next-line
    [commit, diagram?.relations, diagramId],
  )

  const onConnect = useCallback(
    (c: Connection) => {
      if (!c.source || !c.target || c.source === c.target || c.source.startsWith('note:') || c.target.startsWith('note:')) return
      // A new line is a plain relation; the editor can turn it into a foreign key.
      const r = withEnds({ id: uid(), from: c.source, to: c.target, type: '1-n' as const, label: '' }, 'one', 'many')
      editDiagram((d) => ({ ...d, relations: [...d.relations, r] }))
      setSel({ kind: 'relation', id: r.id })
    },
    [editDiagram],
  )

  const connectRef = useRef(onConnect)
  connectRef.current = onConnect

  const viewCenter = () => stage.newSpot(210)

  const place = (entityId: string, at?: { x: number; y: number }) => {
    if (!diagram) return
    if (diagram.placements.some((p) => p.entityId === entityId)) {
      setSel({ kind: 'entity', id: entityId })
      return
    }
    const c = at ?? viewCenter()
    const { x, y } = freeSpot(diagram, snap(c.x), snap(c.y))
    editDiagram((d) => ({ ...d, placements: [...d.placements, { entityId, x, y }] }))
    setSel({ kind: 'entity', id: entityId })
  }

  const createEntity = (kind: EntityKind, name: string) => {
    if (!diagram) return
    const e = newEntity(kind, project.entities.length + 1)
    if (name) {
      e.logicalName = name
      e.physicalName = /^[\w]+$/.test(name) ? name : e.physicalName
    }
    const c = viewCenter()
    const { x, y } = freeSpot(diagram, snap(c.x), snap(c.y))
    commit((p) => ({
      ...p,
      entities: [...p.entities, e],
      diagrams: p.diagrams.map((d) => (d.type === 'er' && d.id === diagram.id ? { ...d, placements: [...d.placements, { entityId: e.id, x, y }] } : d)),
    }))
    setSel({ kind: 'entity', id: e.id })
  }

  // The table goes on the internal clipboard (Ctrl+V duplicates it) and its name on the system's.
  const copyTable = (id: string) => {
    const ent = entMap.get(id)
    if (!ent) return
    colClipRef.current = null
    setColClip(null)
    clip.current = id
    const text = display === 'logical' ? ent.logicalName || ent.physicalName : ent.physicalName || ent.logicalName
    if (text) void onCopy(text)
  }
  const duplicateEntity = (id: string) => {
    const src = entMap.get(id)
    if (!src || !diagram) return
    const copy = cloneEntity(src)
    const at = diagram.placements.find((p) => p.entityId === id)
    const base = at ? { x: at.x + 36, y: at.y + 36 } : (({ x, y }) => ({ x: snap(x), y: snap(y) }))(viewCenter())
    const { x, y } = freeSpot(diagram, base.x, base.y)
    commit((p) => ({
      ...p,
      entities: [...p.entities, copy],
      diagrams: p.diagrams.map((d) => (d.type === 'er' && d.id === diagram.id ? { ...d, placements: [...d.placements, { entityId: copy.id, x, y }] } : d)),
    }))
    setSel({ kind: 'entity', id: copy.id })
  }
  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setQuick(null)
        setEndMenu(null)
        setColEdit(null)
        setTableEdit(null)
        setGroup(new Set())
        setNoteSel(null)
      }
    }
    window.addEventListener('keydown', onEsc)
    return () => window.removeEventListener('keydown', onEsc)
  }, [])
  const dupRef = useRef(duplicateEntity)
  const selRef = useRef(sel)
  const colSelRef = useRef(colSel)
  const reorderColRef = useRef<(step: number) => boolean>(() => false)
  const moveColSelRef = useRef<(step: number) => boolean>(() => false)
  const nextTableRef = useRef<(step: number) => boolean>(() => false)
  const addColRef = useRef<() => boolean>(() => false)
  const enterRef = useRef<() => boolean>(() => false)
  const deleteColumnRef = useRef<() => boolean>(() => false)
  const copyNameRef = useRef<() => 'column' | 'table' | null>(() => null)
  useEffect(() => {
    dupRef.current = duplicateEntity
    pasteColRef.current = pasteColumn
    selRef.current = sel
    colSelRef.current = colSel
    // Shift+Up / Down moves the selected column one place (among the rows that are shown).
    reorderColRef.current = (step) => {
      if (!colSel) return false
      const ent = latest.current.entities.find((e) => e.id === colSel.entityId)
      const pkOnly = diagram?.placements.find((pl) => pl.entityId === colSel.entityId)?.pkOnly
      const rows = (pkOnly ? ent?.columns.filter((c) => c.pk) : ent?.columns) ?? []
      const i = rows.findIndex((c) => c.id === colSel.columnId)
      const target = rows[i + step]
      if (i < 0) return false
      if (target) onMoveColumn(colSel.entityId, colSel.columnId, target.id)
      return true
    }
    // Up / Down moves the column selection through the rows that are currently shown.
    moveColSelRef.current = (step) => {
      if (!colSel) return false
      const ent = latest.current.entities.find((e) => e.id === colSel.entityId)
      const pkOnly = diagram?.placements.find((pl) => pl.entityId === colSel.entityId)?.pkOnly
      const rows = (pkOnly ? ent?.columns.filter((c) => c.pk) : ent?.columns) ?? []
      const i = rows.findIndex((c) => c.id === colSel.columnId)
      const next = rows[Math.max(0, Math.min(rows.length - 1, (i < 0 ? 0 : i) + step))]
      if (!next) return false
      setColSel({ entityId: colSel.entityId, columnId: next.id })
      setColEdit((b) => (b && b.entityId === colSel.entityId ? { ...b, columnId: next.id } : b))
      return true
    }
    // Ctrl/Cmd+Enter adds a column to the selected table (or the table of the selected column).
    addColRef.current = () => {
      const id = colSel?.entityId ?? (sel?.kind === 'entity' ? sel.id : null)
      if (!id) return false
      addColumn(id)
      return true
    }
    // Tab / Shift+Tab selects the next / previous table of the diagram (in placement order).
    nextTableRef.current = (step) => {
      const id = colSel?.entityId ?? (sel?.kind === 'entity' ? sel.id : null)
      const list = diagram?.placements.filter((pl) => entMap.has(pl.entityId)) ?? []
      if (!list.length) return false
      const next =
        list[
          stepIndex(
            list.length,
            list.findIndex((pl) => pl.entityId === id),
            step,
          )
        ]
      setSel({ kind: 'entity', id: next.entityId })
      setColSel(null)
      setColEdit(null)
      setTableEdit(null)
      setQuick(null)
      stage.reveal(next.entityId, { x: next.x, y: next.y, width: dims[next.entityId]?.width ?? 220, height: dims[next.entityId]?.height ?? 120 })
      return true
    }
    // Enter on a selected column edits it; on a selected table it opens the table bubble.
    enterRef.current = () => {
      if (colSel) {
        const row = document.querySelector(`[data-col="${colSel.columnId}"]`)?.getBoundingClientRect()
        if (!row) return false
        setTableEdit(null)
        setQuick(null)
        setColEdit({ ...colSel, ...stage.point(row.left, row.bottom + 6) })
        return true
      }
      if (sel?.kind !== 'entity') return false
      openTableEdit(sel.id)
      return true
    }
    // Delete / Backspace removes just the selected column row (not the whole table).
    deleteColumnRef.current = () => {
      if (!colSel) return false
      removeColumn(colSel.entityId, colSel.columnId)
      return true
    }
    // Ctrl+C copies the selected column's (or table's) name: physical for 両方/物理, logical for 論理.
    copyNameRef.current = () => {
      const pick = (l: string, p: string) => (display === 'logical' ? l || p : p || l)
      const ent = latest.current.entities.find((e) => e.id === (colSel?.entityId ?? sel?.id))
      if (colSel) {
        const c = ent?.columns.find((x) => x.id === colSel.columnId)
        if (!c) return null
        // The name goes to the system clipboard; the column itself stays on the internal one for pasting.
        colClipRef.current = c
        clip.current = null
        setColClip(c)
        const text = pick(c.logicalName, c.physicalName)
        if (text) onCopy(text)
        return 'column'
      }
      if (sel?.kind !== 'entity' || !ent) return null
      colClipRef.current = null
      setColClip(null)
      const text = pick(ent.logicalName, ent.physicalName)
      if (text) onCopy(text)
      return 'table'
    }
  })
  // A chosen column takes the same keys as a class's member and a lifeline's state (../../board/itemKeys), before the board's own below.
  useItemKeys(!!colSel, {
    choose: (step) => void moveColSelRef.current(step),
    move: (step) => void reorderColRef.current(step),
    edit: () => void enterRef.current(),
    add: () => void addColRef.current(),
    remove: () => void deleteColumnRef.current(),
    copy: () => void copyNameRef.current(),
    paste: colClip && colSel ? () => pasteColRef.current(colSel.entityId) : undefined,
    release: () => {
      setColSel(null)
      setColEdit(null)
      setQuick(null)
    },
  })
  // Space, with a table or a relation chosen, opens the bar a long press opens (a second Space closes it).
  useBoardKeys({
    space: () => {
      if (hold) return (setHold(null), true)
      if (sel?.kind === 'entity') return openOn('node', sel.id, 'entity')
      if (sel?.kind === 'relation') return openOn('edge', sel.id, 'relation')
      return false
    },
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      // Typing in a field or in an editor (the Markdown pane is a CodeMirror editor): the keys are the text's.
      if (forText(e)) return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (deleteColumnRef.current()) e.preventDefault()
        return
      }
      if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (tag !== 'BUTTON' && tag !== 'A' && nextTableRef.current(e.shiftKey ? -1 : 1)) e.preventDefault()
        return
      }
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (reorderColRef.current(e.key === 'ArrowDown' ? 1 : -1)) e.preventDefault()
        return
      }
      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        if (moveColSelRef.current(e.key === 'ArrowDown' ? 1 : -1)) e.preventDefault()
        return
      }
      if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
        if (addColRef.current()) e.preventDefault()
        return
      }
      if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        // A focused button/link keeps its own Enter behaviour.
        if (tag !== 'BUTTON' && tag !== 'A' && enterRef.current()) e.preventDefault()
        return
      }
      if (!(e.metaKey || e.ctrlKey)) return
      const k = e.key.toLowerCase()
      const s = selRef.current
      if (k === 'c') {
        const copied = copyNameRef.current()
        // A table also stays on the internal clipboard so Ctrl+V still duplicates it.
        if (copied === 'table' && s?.kind === 'entity') clip.current = s.id
        if (copied) return
      } else if (k === 'v') {
        const target = colSelRef.current?.entityId ?? (s?.kind === 'entity' ? s.id : null)
        if (colClipRef.current && target) {
          e.preventDefault()
          pasteColRef.current(target)
        } else if (clip.current) {
          e.preventDefault()
          dupRef.current(clip.current)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const togglePkOnly = (entityId: string) => {
    editDiagram((d) => ({ ...d, placements: d.placements.map((pl) => (pl.entityId === entityId ? { ...pl, pkOnly: !pl.pkOnly } : pl)) }))
    // The table changes height, so put the bar back above it once it has re-rendered.
    requestAnimationFrame(() => showQuickFor(entityId))
  }

  // The icon bar sits above the selected table and follows it.
  // With a column selected the bar offers column tools instead of table tools.
  const showQuickFor = (id: string) => openAbove(colSelRef.current?.entityId === id ? 'column' : 'entity', id)
  // Table bubble: opened by double-click / long-press / Enter, centred on the stage.
  const openTableEdit = (id: string) => {
    setSel({ kind: 'entity', id })
    setQuick(null)
    setColEdit(null)
    setTableEdit({ entityId: id })
  }
  // Icons that installed plugins add to the bar for the selected table(s) / column.
  const pluginItems = (target: 'entity' | 'column', entityIds: string[], columnId?: string): IconItem[] =>
    plugins.actionsFor(target).map((ref) => ({
      key: `plugin:${ref.plugin.pkg.id}:${ref.action.id}`,
      label: ref.action.label,
      path: ref.action.icon ?? PLUGIN_ICON,
      onClick: () => plugins.run(ref, buildInput(project, diagram ?? null, ref.action, { entityIds, columnId })),
    }))
  // Click or tap on empty canvas: drop the selection and hide the icon bars.
  const paneTap = () => {
    setSel(null)
    setGroup(new Set())
    setColSel(null)
    setColEdit(null)
    setTableEdit(null)
    setNoteSel(null)
    if (Date.now() - quickAt.current > 600) setQuick(null)
  }
  const paneTaps = usePaneTap(() => paneTap())
  const selKey = sel?.kind === 'entity' ? sel.id : null
  const colKey = colSel ? colSel.columnId : ''
  const editing = !!colEdit || !!tableEdit
  useEffect(() => {
    if (!selKey || editing) {
      setQuick((q) => (q?.kind === 'entity' || q?.kind === 'column' ? null : q))
      return
    }
    showQuickFor(selKey)
    // eslint-disable-next-line
  }, [selKey, colKey, editing])

  // Group selection: one icon bar above the selected nodes, following them.
  const showGroupBar = () => openOver('group', group)
  // Lines the chosen tables and memos up (left, centre, right, top, bottom); the bubble follows them.
  const alignItems = useAlignItems(group, (moves) => {
    editDiagram((d) => ({ ...d, placements: d.placements.map((pl) => (moves.has(pl.entityId) ? { ...pl, ...moves.get(pl.entityId)! } : pl)), notes: moveNotes(d.notes, moves, new Map()) }))
    setTimeout(showGroupBar, 60)
  })
  const removeGroup = () => {
    const entIds = new Set([...group].filter((id) => !id.startsWith('note:')))
    const noteIds = new Set([...group].filter((id) => id.startsWith('note:')).map((id) => id.slice(5)))
    editDiagram((d) => ({
      ...d,
      placements: d.placements.filter((pl) => !entIds.has(pl.entityId)),
      relations: d.relations.filter((r) => !entIds.has(r.from) && !entIds.has(r.to)),
      notes: pruneNotes(
        d.notes.filter((n) => !noteIds.has(n.id)),
        entIds,
      ),
    }))
    setGroup(new Set())
    setSel(null)
    setQuick(null)
  }

  // A tap on the empty canvas right after (the end of the same gesture) must not close it again.
  const openQuick = (kind: 'entity' | 'relation' | 'pane' | 'notelink', id: string, clientX: number, clientY: number) => {
    quickAt.current = Date.now()
    openAt(kind, id, clientX, clientY)
  }
  // The panel of what can be added new, in the middle of the stage (the ＋ button, Alt+Enter).
  const openAdd = () => {
    quickAt.current = Date.now()
    openMiddle('pane')
  }

  const addNote = (target: string | null, x: number, y: number) => {
    noteActions.add(newNote(snap(x), snap(y), target))
    setQuick(null)
  }
  const addLink = (x: number, y: number) => {
    noteActions.add(newLinkNote(snap(x), snap(y)))
    setQuick(null)
  }
  const addColumn = (entityId: string) => {
    const e = entMap.get(entityId)
    if (!e) return
    const col = newColumn({ logicalName: tr('項目{n}', { n: e.columns.length + 1 }), physicalName: `column_${e.columns.length + 1}`, notNull: true })
    commit((p) => ({
      ...p,
      entities: p.entities.map((x) => (x.id === entityId ? { ...x, columns: [...x.columns, col] } : x)),
      // A new column would be hidden in PK-only mode, so show everything in this diagram.
      diagrams: p.diagrams.map((d) => (d.type === 'er' && d.id === diagram.id ? { ...d, placements: d.placements.map((pl) => (pl.entityId === entityId ? { ...pl, pkOnly: false } : pl)) } : d)),
    }))
    setSel({ kind: 'entity', id: entityId })
    setColSel({ entityId, columnId: col.id })
    setTableEdit(null)
    // Open the bubble beside the table so the new column can be named right away.
    const pl = diagram?.placements.find((p) => p.entityId === entityId)
    if (pl) {
      const s = flowToScreenPosition({ x: pl.x + (dims[entityId]?.width ?? 220) + 16, y: pl.y })
      setColEdit({ entityId, columnId: col.id, ...stage.point(s.x, s.y) })
    }
    setQuick(null)
  }
  const removeFromDiagram = (entityId: string) => {
    editDiagram((d) => ({
      ...d,
      placements: d.placements.filter((x) => x.entityId !== entityId),
      relations: d.relations.filter((r) => r.from !== entityId && r.to !== entityId),
      notes: pruneNotes(d.notes, new Set([entityId])),
    }))
    setSel(null)
    setQuick(null)
  }
  const deleteEntity = (id: string) => {
    commit((p) => removeEntities(p, new Set([id])))
    setSel(null)
    setColSel(null)
    setTableEdit(null)
  }
  // The tables and memos chosen together, taken out of the project for good (a long press on one of them).
  const deleteGroup = () => {
    const ids = [...group]
    const tables = new Set(ids.filter((id) => !id.startsWith('note:')))
    const noteIds = new Set(ids.filter((id) => id.startsWith('note:')).map((id) => id.slice(5)))
    commit((p) => {
      const q = removeEntities(p, tables)
      return noteIds.size ? { ...q, diagrams: q.diagrams.map((d) => (d.id === diagram?.id ? { ...d, notes: d.notes.filter((n) => !noteIds.has(n.id)) } : d)) } : q
    })
    setGroup(new Set())
    setSel(null)
    setColSel(null)
    setTableEdit(null)
    setQuick(null)
  }
  // Straight, curved (an ER line is a curve unless set otherwise) or right-angled: the icons of a chosen relation.
  const relShapeItems = (id: string): IconItem[] => {
    const cur = diagram?.relations.find((x) => x.id === id)?.shape ?? 'curve'
    return LINE_SHAPES.map((s) => ({
      key: `shape-${s}`,
      label: SHAPE_LABEL[s](),
      path: SHAPE_ICON[s],
      on: cur === s,
      onClick: () => editDiagram((d) => ({ ...d, relations: d.relations.map((x) => (x.id === id ? { ...x, shape: s === 'curve' ? undefined : s } : x)) })),
    }))
  }
  const removeRelation = (id: string) => {
    editDiagram((d) => ({ ...d, relations: d.relations.filter((r) => r.id !== id), notes: pruneNotes(d.notes, new Set([id])) }))
    setSel(null)
    setQuick(null)
  }
  const swapRelation = (id: string) => {
    editDiagram((d) => ({
      ...d,
      relations: d.relations.map((r) => {
        if (r.id !== id) return r
        const k = endKinds(r)
        return withEnds({ ...r, from: r.to, to: r.from }, k.to, k.from)
      }),
    }))
    setQuick(null)
  }
  const setEndKind = (relationId: string, end: End, kind: EndKind) => {
    editDiagram((d) => ({
      ...d,
      relations: d.relations.map((r) => {
        if (r.id !== relationId) return r
        const k = endKinds(r)
        return end === 'from' ? withEnds(r, kind, k.to) : withEnds(r, k.from, kind)
      }),
    }))
    setEndMenu(null)
  }
  const removeNoteTarget = (noteId: string, targetId: string) => {
    noteActions.unlink(noteId, targetId)
    setQuick(null)
  }
  const showNoteBar = (noteId: string) => openAbove('note', noteId, noteNodeId(noteId))
  // Where a new memo about a table / a relation goes: beside the table, above the middle of the line.
  const notePosFor = (target: string) => {
    const pl = diagram?.placements.find((p) => p.entityId === target)
    if (pl) return { x: pl.x + (dims[target]?.width ?? 220) + 48, y: pl.y - 24 }
    const r = diagram?.relations.find((x) => x.id === target)
    const a = diagram?.placements.find((p) => p.entityId === r?.from)
    const b = diagram?.placements.find((p) => p.entityId === r?.to)
    return { x: ((a?.x ?? 0) + (b?.x ?? 0)) / 2 + 60, y: ((a?.y ?? 0) + (b?.y ?? 0)) / 2 - 80 }
  }
  const nameOf = (id: string) => {
    const e = entMap.get(id)
    return e ? names(e.logicalName, e.physicalName, display).main : ''
  }

  // Puts the tables in order by their relations (the sizes are what the screen measured), then fits the view to them.
  const tidy = (o?: TidyOptions) => {
    const sizes = new Map(Object.entries(dims).map(([id, s]) => [id, { w: s.width, h: s.height }]))
    editDiagram((d) => TIDIERS.er.run(latest.current, d, o, sizes) as ErDiagram)
    setTimeout(() => apiRef.current?.fit?.(), 80)
  }
  useBoardApi(apiRef, {
    tidy,
    tidyMenu: TIDIERS.er.menu,
    place,
    create: createEntity,
    openPicker: () => setPicker((p) => (p ? null : viewCenter())),
    openAdd,
    addMemo: () => {
      if (sel) {
        const p = notePosFor(sel.id)
        return addNote(sel.id, p.x, p.y)
      }
      const at = middle()
      if (at) addNote(null, at.x, at.y)
    },
    removeChosen: (purge) => {
      if (colSel) return false
      if (group.size >= 2) return (purge ? deleteGroup() : removeGroup(), true)
      if (noteSel) return (noteActions.remove(noteSel), setNoteSel(null), true)
      if (!sel) return false
      if (sel.kind === 'relation') return (removeRelation(sel.id), true)
      return (purge ? deleteEntity(sel.id) : removeFromDiagram(sel.id), true)
    },
  })

  return (
    <div
      className="board"
      ref={wrap}
      data-locked={locked ? '' : undefined}
      onPointerDownCapture={(ev) => {
        setPointerKind(ev.pointerType)
        paneTaps.handlers.down(ev)
        held.down(ev)
      }}
      onPointerMoveCapture={(ev) => {
        paneTaps.handlers.move(ev)
        held.move(ev)
      }}
      onPointerUpCapture={(ev) => {
        held.up()
        paneTaps.handlers.up(ev)
      }}
      onPointerCancelCapture={() => {
        held.cancel()
        paneTaps.handlers.cancel()
      }}
      onClickCapture={held.click}
      onDoubleClick={(ev) => {
        if (diagram && (ev.target as HTMLElement).classList.contains('react-flow__pane')) openQuick('pane', '', ev.clientX, ev.clientY)
      }}
    >
      <NoteTextProvider notes={diagram?.notes ?? []}>
        <ReactFlow
          onlyRenderVisibleElements={(diagram?.placements.length ?? 0) >= VISIBLE_ONLY_FROM}
          nodes={allNodes}
          edges={allEdges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onConnectStart={(_, c) => dropTarget.start(c.nodeId)}
          onConnectEnd={(ev, state) => {
            dropTarget.end()
            // Dragging from a memo's dot: whatever table or relation it is dropped on gets a dotted line.
            const from = state.fromNode?.id
            const pt = 'changedTouches' in ev ? ev.changedTouches[0] : ev
            const table = boxAt(pt.clientX, pt.clientY, '.react-flow__node-entity')?.dataset.id
            // Dropped on a table's body instead of one of its dots: still a relation (a dot-to-dot drop connected already).
            if (from && !from.startsWith('note:')) {
              if (!state.toHandle && table && table !== from) connectRef.current({ source: from, target: table, sourceHandle: null, targetHandle: null })
              return
            }
            if (!from?.startsWith('note:')) return
            const to = table ?? document.elementFromPoint(pt.clientX, pt.clientY)?.closest('.react-flow__edge-relation')?.getAttribute('data-id')
            if (to) noteActions.link(noteIdOf(from), to)
          }}
          onNodeClick={(ev, n) => {
            // Shift / Cmd / Ctrl+click changes the selection through React Flow's own select changes.
            if (hasModifier(ev)) return
            if (n.type === 'note') {
              setSel(null)
              setColSel(null)
              setNoteSel(noteIdOf(n.id))
              requestAnimationFrame(() => showNoteBar(noteIdOf(n.id)))
              return
            }
            setNoteSel(null)
            if (n.type === 'entity') setSel({ kind: 'entity', id: n.id })
            // The row's own click handler ran first; any other click on a table clears the column.
            if (!colClicked.current) setColSel(null)
            colClicked.current = false
          }}
          onEdgeClick={(ev, e) => {
            if (e.type === 'noteLink') {
              if (e.data) openQuick('notelink', `${e.data.noteId}:${e.data.targetId}`, ev.clientX, ev.clientY)
              return
            }
            if (e.type !== 'relation') return
            setSel({ kind: 'relation', id: e.id })
            setColSel(null)
            setGroup(new Set())
            openQuick('relation', e.id, ev.clientX, ev.clientY)
          }}
          onNodeDoubleClick={(_, n) => {
            if (n.type === 'entity') openTableEdit(n.id)
          }}
          onEdgeDoubleClick={(_ev, e) => {
            if (e.type === 'relation') {
              setQuick(null)
              setLabelEdit(e.id)
            }
          }}
          onPaneClick={() => {
            // Already handled from the pointer events of a tap.
            if (paneTaps.clicked()) return
            paneTap()
          }}
          nodesDraggable={!locked}
          nodesConnectable={!locked}
          {...selectionFlowProps(prefs.selectMode)}
          onMoveStart={() => {
            setQuick(null)
            setColEdit(null)
            setTableEdit(null)
          }}
          deleteKeyCode={colSel ? null : ['Backspace', 'Delete']}
          disableKeyboardA11y={!!colSel}
          onNodeDragStart={(_, n) => {
            checkpoint()
            setQuick(null)
            setTableEdit(null)
            // Dragging a member of the group moves the whole group; anything else becomes the single selection.
            if (n.type === 'entity' && !group.has(n.id)) setSel({ kind: 'entity', id: n.id })
          }}
          onNodeDragStop={(_, n) => {
            if (group.size >= 2) requestAnimationFrame(() => showGroupBar())
            else if (n.type === 'entity') showQuickFor(n.id)
          }}
          onMoveEnd={(_, vp) => {
            if (diagramId) viewports.current[diagramId] = vp
            if (group.size >= 2) requestAnimationFrame(() => showGroupBar())
            else if (selKey && !colEdit && !tableEdit) requestAnimationFrame(() => showQuickFor(selKey))
          }}
          {...FLOW_DEFAULTS}
        >
          <FlowBackdrop />
        </ReactFlow>
      </NoteTextProvider>
      {diagram.placements.length === 0 && <div className="empty-hint">{emptyHint(true)}</div>}
      {quick?.kind === 'group' && (
        <IconBar
          x={quick.x}
          y={quick.y}
          onClose={() => setGroup(new Set())}
          paint={[...group]}
          items={[
            ...alignItems,
            { key: 'remove', label: tr('{size}件を図から外す', { size: group.size }), path: 'M12 3a9 9 0 100 18 9 9 0 000-18z M8 12h8', onClick: removeGroup },
            ...pluginItems(
              'entity',
              [...group].filter((id) => !id.startsWith('note:')),
            ),
          ]}
        />
      )}
      {quick?.kind === 'column' && colSel && (
        <IconBar
          x={quick.x}
          y={quick.y}
          paint={[colSel.columnId]}
          fillOnly
          onClose={() => {
            setColSel(null)
            setSel(null)
            setQuick(null)
          }}
          items={[
            { key: 'edit', label: tr('編集'), path: 'M4 20h4L19 9l-4-4L4 16z M13 7l4 4', onClick: () => enterRef.current() },
            { key: 'copy', label: tr('コピー'), path: 'M9 9h11v11H9z M5 15V4h11', onClick: () => copyColumn(colSel.entityId, colSel.columnId) },
            ...(colClip ? [{ key: 'paste', label: tr('貼り付け'), path: 'M9 4h6v3H9z M7 5.5H5v15h14v-15h-2 M9 13h6 M12 10v6', onClick: () => pasteColumn(colSel.entityId) }] : []),
            {
              key: 'fk',
              label: tr('FKを設定'),
              path: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1 M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
              onClick: () => {
                const ent = entMap.get(colSel.entityId)
                const key = ent?.foreignKeys?.find((k) => k.columns.includes(colSel.columnId))
                setFkEdit({ childId: colSel.entityId, columnId: colSel.columnId, fkId: key?.id })
                setQuick(null)
              },
            },
            { key: 'up', label: tr('上へ'), path: 'M12 19V5 M6 11l6-6 6 6', onClick: () => reorderColRef.current(-1) },
            { key: 'down', label: tr('下へ'), path: 'M12 5v14 M6 13l6 6 6-6', onClick: () => reorderColRef.current(1) },
            { key: 'add', label: tr('カラム追加'), path: 'M3 5h18v14H3z M3 10h18 M12 12.5v5 M9.5 15h5', onClick: () => addColumn(colSel.entityId) },
            { key: 'del', label: tr('削除'), path: 'M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13', onClick: () => removeColumn(colSel.entityId, colSel.columnId) },
            ...pluginItems('column', [colSel.entityId], colSel.columnId),
          ]}
        />
      )}
      {quick?.kind === 'note' && <NoteBubble x={quick.x} y={quick.y} note={diagram?.notes.find((n) => n.id === quick.id)} actions={noteActions} onClose={() => setQuick(null)} />}
      {quick?.kind === 'notelink' && (
        <IconBar
          x={quick.x}
          y={quick.y}
          onClose={() => setQuick(null)}
          items={[{ key: 'del', label: tr('点線を削除'), path: 'M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13', onClick: () => removeNoteTarget(...(quick.id.split(':') as [string, string])) }]}
        />
      )}
      {hold && diagram && !hold.node && !hold.edge && <PaneHoldBar key="pane" hold={hold} onClose={() => setHold(null)} />}
      {hold && diagram && hold.node && group.size >= 2 && group.has(hold.node.id) && (
        <HoldBar key="group" hold={hold} label={tr('{size}件を削除', { size: group.size })} paint={[...group]} onDelete={deleteGroup} onClose={() => setHold(null)} />
      )}
      {hold && diagram && (hold.node || hold.edge) && !(hold.node && group.size >= 2 && group.has(hold.node.id)) && (
        <HoldBar
          key={`${hold.node?.id ?? hold.edge?.id}`}
          hold={hold}
          label={tr('削除')}
          memo={
            hold.node?.type === 'entity' || hold.edge?.type === 'relation'
              ? () => addNote(hold.node?.id ?? hold.edge!.id, notePosFor(hold.node?.id ?? hold.edge!.id).x, notePosFor(hold.node?.id ?? hold.edge!.id).y)
              : undefined
          }
          docId={hold.node?.type === 'entity' || hold.edge?.type === 'relation' ? (hold.node?.id ?? hold.edge!.id) : undefined}
          extra={
            hold.node?.type === 'entity'
              ? [
                  { key: 'duplicate', label: tr('複製'), path: HOLD_ICONS.duplicate, onClick: () => duplicateEntity(hold.node!.id) },
                  { key: 'copy', label: tr('コピー'), path: HOLD_ICONS.copy, onClick: () => copyTable(hold.node!.id) },
                  ...(colClip || clip.current
                    ? [{ key: 'paste', label: tr('貼り付け'), path: HOLD_ICONS.paste, onClick: () => (colClip ? pasteColumn(hold.node!.id) : clip.current && duplicateEntity(clip.current)) }]
                    : []),
                ]
              : undefined
          }
          paint={hold.node ? (hold.node.type === 'entity' ? [hold.node.id] : undefined) : hold.edge!.type === 'relation' ? [hold.edge!.id] : undefined}
          line={!!hold.edge}
          onDelete={() => {
            if (hold.node?.type === 'entity') deleteEntity(hold.node.id)
            else if (hold.node?.type === 'note') noteActions.remove(noteIdOf(hold.node.id))
            else if (hold.edge?.type === 'noteLink') noteActions.unlink(...(hold.edge.id.slice(3).split(':') as [string, string]))
            else if (hold.edge?.type === 'relation') removeRelation(hold.edge.id)
          }}
          onClose={() => setHold(null)}
        />
      )}
      {quick && quick.kind !== 'group' && quick.kind !== 'column' && quick.kind !== 'note' && quick.kind !== 'notelink' && (
        <QuickBar
          kind={quick.kind}
          extra={quick.kind === 'entity' ? pluginItems('entity', [quick.id]) : quick.kind === 'relation' ? relShapeItems(quick.id) : undefined}
          paint={quick.kind === 'pane' ? undefined : [quick.id]}
          pkOnly={quick.kind === 'entity' && !!diagram.placements.find((p) => p.entityId === quick.id)?.pkOnly}
          x={quick.x}
          y={quick.y}
          onClose={() => setQuick(null)}
          actions={
            quick.kind === 'entity'
              ? {
                  editTable: () => openTableEdit(quick.id),
                  // A sequence has no columns.
                  ...(entMap.get(quick.id)?.kind === 'sequence'
                    ? {}
                    : {
                        addColumn: () => addColumn(quick.id),
                        pkOnly: () => togglePkOnly(quick.id),
                      }),
                  remove: () => removeFromDiagram(quick.id),
                }
              : quick.kind === 'relation'
                ? {
                    label: () => {
                      setLabelEdit(quick.id)
                      setQuick(null)
                    },
                    swap: () => swapRelation(quick.id),
                    remove: () => removeRelation(quick.id),
                  }
                : // What is added most comes first: a new table, then one that exists already, then a sequence, then the memo and the link.
                  {
                    newTable: () => {
                      createEntity('table', '')
                      setQuick(null)
                    },
                    pickTable: () => {
                      setPicker({ x: quick.fx, y: quick.fy })
                      setQuick(null)
                    },
                    newSequence: () => {
                      createEntity('sequence', '')
                      setQuick(null)
                    },
                    note: () => addNote(null, quick.fx, quick.fy),
                    diagramLink: () => addLink(quick.fx, quick.fy),
                  }
          }
        />
      )}
      {fkEdit && entMap.get(fkEdit.childId) && (
        <FkBubble
          key={`${fkEdit.childId}:${fkEdit.fkId ?? fkEdit.columnId ?? fkEdit.parentId ?? ''}`}
          entities={project.entities}
          child={entMap.get(fkEdit.childId)!}
          columnId={fkEdit.columnId}
          parentId={fkEdit.parentId}
          existing={fkEdit.fkId ? entMap.get(fkEdit.childId)!.foreignKeys?.find((k) => k.id === fkEdit.fkId) : undefined}
          onApply={(fk, fresh) => applyForeignKey(fkEdit.childId, fk, fresh)}
          onRemove={() => fkEdit.fkId && removeFk(fkEdit.fkId)}
          onLineOnly={
            fkEdit.parentId
              ? () => {
                  const r = withEnds({ id: uid(), from: fkEdit.parentId!, to: fkEdit.childId, type: '1-n' as const, label: '' }, 'one', 'many')
                  editDiagram((d) => ({ ...d, relations: [...d.relations, r] }))
                  setSel({ kind: 'relation', id: r.id })
                  setFkEdit(null)
                }
              : undefined
          }
          onClose={() => setFkEdit(null)}
        />
      )}
      <AddButton onClick={openAdd} />
      <FindButton label={tr('テーブル一覧')} onClick={() => setPicker((p) => (p ? null : viewCenter()))} />
      {picker && diagram && (
        <TablePicker
          entities={project.entities}
          placed={new Set(diagram.placements.map((p) => p.entityId))}
          stamps={project.stamps}
          usedIn={(id) => project.diagrams.filter((d) => d.type === 'er' && d.placements.some((pl) => pl.entityId === id)).length}
          onPick={(id) => {
            place(id, picker)
            setPicker(null)
          }}
          onDelete={(id) => commit((p) => removeEntities(p, new Set([id])))}
          onClose={() => setPicker(null)}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {tableEdit && diagram && entMap.get(tableEdit.entityId) && (
        <TableBubble
          entities={project.entities}
          key={tableEdit.entityId}
          entity={entMap.get(tableEdit.entityId)!}
          usedIn={project.diagrams.filter((d) => d.type === 'er' && d.placements.some((p) => p.entityId === tableEdit.entityId)).length}
          commit={commit}
          onAddColumn={() => addColumn(tableEdit.entityId)}
          onDelete={() => deleteEntity(tableEdit.entityId)}
          onClose={() => setTableEdit(null)}
        />
      )}
      {colEdit && diagram && entMap.get(colEdit.entityId) && (
        <ColumnBubble
          key={colEdit.columnId}
          entity={entMap.get(colEdit.entityId)!}
          sequences={project.entities.filter((e) => e.kind === 'sequence')}
          columnId={colEdit.columnId}
          x={colEdit.x}
          y={colEdit.y}
          bounds={{ w: wrap.current?.clientWidth ?? 1000, h: wrap.current?.clientHeight ?? 700 }}
          commit={commit}
          onDelete={() => removeColumn(colEdit.entityId, colEdit.columnId)}
          onAddColumn={() => addColumn(colEdit.entityId)}
          onCopyColumn={() => copyColumn(colEdit.entityId, colEdit.columnId)}
          prevId={shownRows(colEdit.entityId, colEdit.columnId).prev}
          nextId={shownRows(colEdit.entityId, colEdit.columnId).next}
          onNavigate={(id) => {
            setColSel({ entityId: colEdit.entityId, columnId: id })
            setColEdit({ ...colEdit, columnId: id })
          }}
          onClose={() => setColEdit(null)}
        />
      )}
      {labelEdit &&
        diagram?.relations.some((x) => x.id === labelEdit) &&
        (() => {
          const r = diagram.relations.find((x) => x.id === labelEdit)!
          const k = r.fkId ? keyOf.get(r.fkId) : undefined
          return (
            <RelationBubble
              key={`${labelEdit}:${r.fkId ?? ''}`}
              entities={project.entities}
              relation={r}
              from={nameOf(r.from)}
              to={nameOf(r.to)}
              fk={k ? { child: k.child, key: k.fk } : undefined}
              onLabel={(label) => editDiagram((d) => ({ ...d, relations: d.relations.map((x) => (x.id === labelEdit ? { ...x, label } : x)) }), `rel:${labelEdit}:label`)}
              onDetail={(detail) => editDiagram((d) => ({ ...d, relations: d.relations.map((x) => (x.id === labelEdit ? { ...x, detail } : x)) }), `rel:${labelEdit}:detail`)}
              onEnds={(f, t) => editDiagram((d) => ({ ...d, relations: d.relations.map((x) => (x.id === labelEdit ? withEnds(x, f, t) : x)) }))}
              onApplyKey={(childId, key, fresh) => {
                applyForeignKey(childId, key, fresh)
                setLabelEdit(null)
              }}
              onToRelation={() => k && keyToRelation(k.fk.id)}
              onClose={() => setLabelEdit(null)}
            />
          )
        })()}
      {endMenu &&
        diagram &&
        (() => {
          const r = diagram.relations.find((x) => x.id === endMenu.relationId)
          if (!r) return null
          const side = endKinds(r)[endMenu.end]
          const who = nameOf(endMenu.end === 'from' ? r.from : r.to)
          return (
            <>
              <div className="menu-scrim" onPointerDown={() => setEndMenu(null)} />
              <div className="end-menu" role="menu" style={{ left: Math.min(endMenu.x, window.innerWidth - 220), top: Math.min(endMenu.y, window.innerHeight - 230) }}>
                <small>{tr('{name} 側の多重度', { name: who })}</small>
                {END_KINDS.map((k) => (
                  <button key={k.kind} className={`btn${side === k.kind ? ' on' : ''}`} onClick={() => setEndKind(r.id, endMenu.end, k.kind)}>
                    {k.label} ({k.hint})
                  </button>
                ))}
              </div>
            </>
          )
        })()}
    </div>
  )
}

export function ErBoard(props: BoardProps<ErDiagram>) {
  return (
    <ReactFlowProvider>
      <ErBoardInner {...props} />
    </ReactFlowProvider>
  )
}
