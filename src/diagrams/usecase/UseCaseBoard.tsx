import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBoardKeys, stepIndex } from '../../board/keys'
import { ReactFlow, ReactFlowProvider, type Connection, type EdgeChange, type NodeChange } from '@xyflow/react'
import { newActor, newUseCase, placementId as nid } from './model'
import { uid } from '../../util'
import { NoteTextProvider } from '../../board/noteText'
import { withBend, withPoints } from '../../board/BendHandle'
import { LINE_SHAPES, SHAPE_ICON, SHAPE_LABEL, shapeOf } from '../../board/linePath'
import { hasModifier, selectionFlowProps, useSelectMode, useTwoFingerNavigation } from '../../board/selection'
import {
  boxAt,
  snap,
  splitNodeChanges,
  useBoardApi,
  useDiagramEdit,
  useDoubleTap,
  useDropTarget,
  useGroupSelection,
  useMeasured,
  usePaneTap,
  useQuick,
  useStage,
  useToast,
  type QuickAt,
} from '../../board/useBoard'
import { FLOW_DEFAULTS, FlowBackdrop, viewportProps } from '../../board/flowDefaults'
import { EdgeGrips, type EdgeEnd } from '../../board/EdgeGrips'
import { useAlignItems } from '../../board/align'
import { isNoteNode, moveNotes, newLinkNote, newNote, noteIdOf, noteNode, noteNodeId, NoteBubble, pruneNotes, useNoteActions } from '../../board/notes'
import { IconBar, type IconItem } from '../../board/IconBar'
import { HOLD_ICONS, HoldBar, PaneHoldBar, useHold } from '../../board/hold'
import { useDocs } from '../../docs/DocContext'
import { ActorPanel, BoundaryPanel, LinkPanel, UseCasePanel } from './Panels'
import { LINK_LABEL, ucEdgeTypes, ucNodeTypes, type UcLinkRFEdge, type UcNoteLinkEdge, type UcRFNode } from './flow'
import type { TidyOptions } from '../tidy'
import { TIDIERS } from '../tidyKinds'
import type { Project, UcDiagram, UcLink, UcLinkType, UseCase } from '../../types'
import type { BoardProps } from '../types'
import { tr } from '../../i18n'
import { FIND_ICON } from '../../Tools'
import { AddButton, emptyHint, FindButton, ItemPicker } from '../../board/ItemPicker'

type Sel = { kind: 'actor' | 'usecase' | 'boundary' | 'link'; id: string } | null
type Quick = QuickAt<'actor' | 'usecase' | 'boundary' | 'link' | 'pane' | 'group' | 'notelink' | 'note'>
type Grow = 'usecase' | 'actor' | 'include' | 'extend' | 'generalize'

const ICON = {
  edit: 'M4 20h4L19 9l-4-4L4 16z M13 7l4 4',
  uc: 'M2 14a7 4.5 0 1014 0 7 4.5 0 10-14 0 M19 3v6 M16 6h6',
  actor: 'M12 6a2.5 2.5 0 100-.01 M12 9v6 M7 11h10 M12 15l-4 5 M12 15l4 5',
  include: 'M3 12h13 M12 8l4 4-4 4',
  extend: 'M21 12H8 M12 8l-4 4 4 4',
  general: 'M3 12h9 M12 7l7 5-7 5z',
  memo: 'M4 4h16v12H10l-5 4v-4H4z',
  link: 'M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1 M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1',
  remove: 'M12 3a9 9 0 100 18 9 9 0 000-18z M8 12h8',
  trash: 'M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13',
  copy: 'M8 8h11v11H8z M5 16V5h11',
}

// Drawing actor -> use case also fills in the definition's actors.
const withActor = (list: UseCase[], actorId: string, ucId: string) =>
  list.map((u) =>
    u.id !== ucId
      ? u
      : !u.primaryActorId
        ? { ...u, primaryActorId: actorId }
        : u.primaryActorId === actorId || u.secondaryActorIds.includes(actorId)
          ? u
          : { ...u, secondaryActorIds: [...u.secondaryActorIds, actorId] },
  )

const dropNotes = (d: UcDiagram, ids: Set<string>): UcDiagram => ({ ...d, notes: pruneNotes(d.notes, ids) })

// What a line can join: actors and use cases (not boundaries or memos).
const BOXES = '.react-flow__node-actor, .react-flow__node-usecase'

const allowedTypes = (a: 'actor' | 'usecase', b: 'actor' | 'usecase'): UcLinkType[] =>
  a === 'actor' && b === 'actor' ? ['generalization'] : a === 'usecase' && b === 'usecase' ? ['include', 'extend', 'generalization'] : ['association']

// Drops every trace of the given actor / use case ids from the whole project.
const purge = (p: Project, ids: Set<string>): Project => ({
  ...p,
  actors: p.actors.filter((a) => !ids.has(a.id)),
  useCases: p.useCases
    .filter((u) => !ids.has(u.id))
    .map((u) => ({
      ...u,
      primaryActorId: u.primaryActorId && ids.has(u.primaryActorId) ? null : u.primaryActorId,
      secondaryActorIds: u.secondaryActorIds.filter((x) => !ids.has(x)),
      relatedIds: u.relatedIds.filter((x) => !ids.has(x)),
    })),
  diagrams: p.diagrams.map((d) => {
    if (d.type !== 'usecase') return d
    // Every placement of the entity goes, and the lines on them.
    const nodes = new Set(d.ucPlacements.filter((x) => ids.has(x.refId)).map(nid))
    const gone = new Set([...ids, ...nodes])
    return {
      ...d,
      ucPlacements: d.ucPlacements.filter((x) => !ids.has(x.refId)),
      ucLinks: d.ucLinks.filter((l) => !gone.has(l.from) && !gone.has(l.to)),
      notes: pruneNotes(d.notes, new Set([...gone, ...d.ucLinks.filter((l) => gone.has(l.from) || gone.has(l.to)).map((l) => l.id)])),
    }
  }),
})

function Board({ project, diagram, commit, live, checkpoint, prefs, viewports, apiRef }: BoardProps<UcDiagram>) {
  const [finder, setFinder] = useState(false)
  useSelectMode(prefs.selectMode)
  useTwoFingerNavigation(prefs.selectMode)
  const wrap = useRef<HTMLDivElement>(null)
  const stage = useStage(wrap)
  const dropTarget = useDropTarget(BOXES)
  const { toast, flash } = useToast()
  const [sel, setSel] = useState<Sel>(null)
  const { quick, setQuick, openAt: openQuick, openAbove, openOver, openMiddle, middle } = useQuick<NonNullable<Quick>['kind']>(stage)
  // A press held on an object opens a bar of its own (deleting it for good), apart from the icons one tap shows.
  const { hold, setHold, openOn, handlers: held } = useHold(stage.point)
  useEffect(() => {
    if (hold) setQuick(null)
  }, [hold, setQuick])
  // Several actors / use cases / memos selected at once (boundaries are never part of it).
  const { group, setGroup, applyChanges } = useGroupSelection(sel?.kind === 'actor' || sel?.kind === 'usecase' ? sel.id : null, sel, {
    show: () => showGroupBar(),
    hide: () => setQuick((q) => (q?.kind === 'group' ? null : q)),
  })

  const [open, setOpen] = useState(false)
  const [dims, measure] = useMeasured()
  const isDouble = useDoubleTap()
  const [noteSel, setNoteSel] = useState<string | null>(null)

  const actorMap = useMemo(() => new Map(project.actors.map((a) => [a.id, a])), [project.actors])
  const ucMap = useMemo(() => new Map(project.useCases.map((u) => [u.id, u])), [project.useCases])
  // Node ids (a placement's `id`, else its refId) -> kind / placement. An actor may have several placements.
  const kindOf = useMemo(() => new Map(diagram.ucPlacements.map((p) => [nid(p), p.kind])), [diagram.ucPlacements])
  const placeOf = useMemo(() => new Map(diagram.ucPlacements.map((p) => [nid(p), p])), [diagram.ucPlacements])
  const refOf = useCallback((nodeId: string) => placeOf.get(nodeId)?.refId ?? nodeId, [placeOf])

  const { edit: editDiagram, editLive } = useDiagramEdit(diagram, commit, live)

  const onTitle = useCallback((id: string, name: string) => editDiagram((d) => ({ ...d, boundaries: d.boundaries.map((b) => (b.id === id ? { ...b, name } : b)) })), [editDiagram])

  const noteActions = useNoteActions(editDiagram)
  const docs = useDocs()

  const nodes = useMemo<UcRFNode[]>(() => {
    const boundaries = diagram.boundaries.map<UcRFNode>((b) => ({
      id: b.id,
      type: 'boundary',
      position: { x: b.x, y: b.y },
      width: b.w,
      height: b.h,
      zIndex: -1,
      dragHandle: '.uc-boundary-title',
      data: { boundary: b, onTitle, onResizeStart: checkpoint },
      selected: sel?.id === b.id,
    }))
    const items = diagram.ucPlacements.flatMap<UcRFNode>((pl) => {
      const id = nid(pl)
      if (pl.kind === 'actor') {
        const actor = actorMap.get(pl.refId)
        return actor ? [{ id, type: 'actor', position: { x: pl.x, y: pl.y }, data: { actor }, selected: sel?.id === id || group.has(id), measured: dims[id] }] : []
      }
      const useCase = ucMap.get(pl.refId)
      return useCase ? [{ id, type: 'usecase', position: { x: pl.x, y: pl.y }, data: { useCase }, selected: sel?.id === id || group.has(id), measured: dims[id] }] : []
    })
    const notes = diagram.notes.map((n) =>
      noteNode(n, { selected: group.has(noteNodeId(n.id)) || noteSel === n.id, actions: noteActions, onResizeStart: checkpoint, handleClass: 'uc-handle', measured: dims[noteNodeId(n.id)] }),
    )
    return [...boundaries, ...items, ...notes]
  }, [diagram.boundaries, diagram.ucPlacements, diagram.notes, actorMap, ucMap, sel, group, noteSel, dims, onTitle, checkpoint, noteActions])

  const edges = useMemo<UcLinkRFEdge[]>(
    () =>
      diagram.ucLinks.flatMap<UcLinkRFEdge>((l) => {
        const sk = kindOf.get(l.from)
        const tk = kindOf.get(l.to)
        if (!sk || !tk) return []
        return [
          {
            id: l.id,
            source: l.from,
            target: l.to,
            type: 'uclink',
            data: {
              type: l.type,
              look: {
                shape: l.shape,
                curveBend: l.curveBend,
                elbowBend: l.elbowBend,
                elbowAxis: l.elbowAxis,
                points: l.points,
                onPoints: (pts) => editDiagram((d) => ({ ...d, ucLinks: d.ucLinks.map((x) => (x.id === l.id ? withPoints(x, pts) : x)) }), `pts:${l.id}`),
                onBend: (shape, v, axis) => editDiagram((d) => ({ ...d, ucLinks: d.ucLinks.map((x) => (x.id === l.id ? withBend(x, shape, v, axis) : x)) }), `bend:${l.id}`),
              },
              sourceKind: sk,
              targetKind: tk,
            },
            selected: sel?.id === l.id,
          },
        ]
      }),
    [diagram.ucLinks, kindOf, sel, editDiagram],
  )

  const noteLinks = useMemo<UcNoteLinkEdge[]>(
    () =>
      diagram.notes.flatMap<UcNoteLinkEdge>((n) =>
        n.targets.flatMap<UcNoteLinkEdge>((tid) => {
          const base = { id: `nl:${n.id}:${tid}`, source: noteNodeId(n.id), type: 'ucnotelink' as const, selectable: false, focusable: false, deletable: false }
          const ids = { noteId: n.id, targetId: tid }
          const k = kindOf.get(tid)
          if (k) return [{ ...base, target: tid, data: { ...ids, kind: 'node' as const, targetKind: k } }]
          if (diagram.boundaries.some((b) => b.id === tid)) return [{ ...base, target: tid, data: { ...ids, kind: 'node' as const, targetKind: 'boundary' as const } }]
          const l = diagram.ucLinks.find((x) => x.id === tid)
          const a = l && kindOf.get(l.from)
          const b = l && kindOf.get(l.to)
          return l && a && b ? [{ ...base, target: l.from, data: { ...ids, kind: 'link' as const, targetKind: a, relTo: l.to, relKinds: [a, b] as ['actor' | 'usecase', 'actor' | 'usecase'] } }] : []
        }),
      ),
    [diagram.notes, diagram.boundaries, diagram.ucLinks, kindOf],
  )
  const allEdges = useMemo(() => [...edges, ...noteLinks], [edges, noteLinks])

  const onNodesChange = useCallback(
    (changes: NodeChange<UcRFNode>[]) => {
      const { moves, sizes, measured, removed } = splitNodeChanges(changes as NodeChange[])
      if (moves.size || sizes.size)
        editLive((d) => ({
          ...d,
          ucPlacements: d.ucPlacements.map((pl) => {
            const m = moves.get(nid(pl))
            return m ? { ...pl, x: m.x, y: m.y } : pl
          }),
          notes: moveNotes(d.notes, moves, sizes),
          boundaries: d.boundaries.map((b) => {
            const m = moves.get(b.id)
            const s = sizes.get(b.id)
            return m || s ? { ...b, ...(m ?? {}), w: s?.width ?? b.w, h: s?.height ?? b.h } : b
          }),
        }))
      // Selection: one actor / use case stays in `sel`; two or more (with memos) become the group.
      const next = applyChanges(changes as NodeChange[], (id) => isNoteNode(id) || kindOf.has(id))
      if (next) {
        if (next.size >= 2) {
          setGroup(next)
          setSel(null)
          setOpen(false)
          setQuick(null)
        } else {
          setGroup(new Set())
          const only = [...next][0]
          const k = only && kindOf.get(only)
          setSel(k ? { kind: k, id: only } : null)
          setNoteSel(only && isNoteNode(only) ? noteIdOf(only) : null)
        }
      }
      if (removed.size) {
        editDiagram((d) => {
          const gone = new Set(removed)
          d.ucLinks.forEach((l) => (removed.has(l.from) || removed.has(l.to)) && gone.add(l.id))
          return {
            ...dropNotes(d, gone),
            notes: dropNotes(d, gone).notes.filter((n) => !removed.has(noteNodeId(n.id))),
            ucPlacements: d.ucPlacements.filter((pl) => !removed.has(nid(pl))),
            boundaries: d.boundaries.filter((b) => !removed.has(b.id)),
            ucLinks: d.ucLinks.filter((l) => !removed.has(l.from) && !removed.has(l.to)),
          }
        })
        setSel(null)
        setGroup(new Set())
        setOpen(false)
      }
      measure(measured)
    },
    [editLive, editDiagram, kindOf, applyChanges, setGroup, measure],
  )

  const onEdgesChange = useCallback(
    (changes: EdgeChange<UcLinkRFEdge | UcNoteLinkEdge>[]) => {
      const removed = new Set(changes.filter((c) => c.type === 'remove').map((c) => c.id))
      if (removed.size) {
        editDiagram((d) => ({ ...dropNotes(d, removed), ucLinks: d.ucLinks.filter((l) => !removed.has(l.id)) }))
        setSel(null)
      }
    },
    [editDiagram],
  )

  const onConnect = useCallback(
    (c: Connection) => {
      const a = kindOf.get(c.source ?? '')
      const b = kindOf.get(c.target ?? '')
      if (!c.source || !c.target || c.source === c.target || !a || !b) return
      const [type] = allowedTypes(a, b)
      // Actors always sit on the "from" side of an association.
      const [from, to] = a === 'usecase' && b === 'actor' ? [c.target, c.source] : [c.source, c.target]
      if (diagram.ucLinks.some((l) => l.type === type && ((l.from === from && l.to === to) || (l.from === to && l.to === from)))) return flash(tr('ここにはつなげません'))
      const link: UcLink = { id: uid(), detail: '', from, to, type }
      commit((p) => ({
        ...p,
        useCases: type === 'association' ? withActor(p.useCases, refOf(from), refOf(to)) : p.useCases,
        diagrams: p.diagrams.map((d) => (d.type === 'usecase' && d.id === diagram.id ? { ...d, ucLinks: [...d.ucLinks, link] } : d)),
      }))
      setSel({ kind: 'link', id: link.id })
    },
    [kindOf, refOf, diagram.ucLinks, diagram.id, commit, flash],
  )

  // Moves one end of a line to another actor / use case (dropped from the dot at that end). The line keeps its kind,
  // so it only goes where that kind may be drawn.
  const reconnect = (id: string, end: EdgeEnd, nodeId: string | null) => {
    const l = diagram.ucLinks.find((x) => x.id === id)
    if (!l || l[end] === nodeId) return
    let from = end === 'from' ? nodeId : l.from
    let to = end === 'to' ? nodeId : l.to
    const a = kindOf.get(from ?? '')
    const b = kindOf.get(to ?? '')
    if (!from || !to || !a || !b) return flash(tr('つなぎ先の上で離してください'))
    if (from === to || !allowedTypes(a, b).includes(l.type)) return flash(tr('ここにはつなげません'))
    // Actors always sit on the "from" side of an association.
    if (a === 'usecase' && b === 'actor') [from, to] = [to, from]
    if (diagram.ucLinks.some((x) => x.id !== id && x.type === l.type && ((x.from === from && x.to === to) || (x.from === to && x.to === from)))) return flash(tr('ここにはつなげません'))
    const [f, t] = [from, to]
    commit((p) => ({
      ...p,
      useCases: l.type === 'association' ? withActor(p.useCases, refOf(f), refOf(t)) : p.useCases,
      diagrams: p.diagrams.map((d) => (d.type === 'usecase' && d.id === diagram.id ? { ...d, ucLinks: d.ucLinks.map((x) => (x.id === id ? { ...x, from: f, to: t } : x)) } : d)),
    }))
  }

  const spot = (at?: { x: number; y: number }) => {
    let { x, y } = at ?? stage.newSpot(150)
    x = snap(x)
    y = snap(y)
    while (diagram.ucPlacements.some((p) => Math.abs(p.x - x) < 24 && Math.abs(p.y - y) < 24)) {
      x += 24
      y += 24
    }
    return { x, y }
  }

  const addActor = (at?: { x: number; y: number }) => {
    const a = newActor(project.actors.length + 1)
    const { x, y } = spot(at)
    commit((p) => ({
      ...p,
      actors: [...p.actors, a],
      diagrams: p.diagrams.map((d) => (d.type === 'usecase' && d.id === diagram.id ? { ...d, ucPlacements: [...d.ucPlacements, { kind: 'actor' as const, refId: a.id, x, y }] } : d)),
    }))
    setSel({ kind: 'actor', id: a.id })
  }
  const addUseCase = (at?: { x: number; y: number }) => {
    const u = newUseCase(project.useCases)
    const { x, y } = spot(at)
    commit((p) => ({
      ...p,
      useCases: [...p.useCases, u],
      diagrams: p.diagrams.map((d) => (d.type === 'usecase' && d.id === diagram.id ? { ...d, ucPlacements: [...d.ucPlacements, { kind: 'usecase' as const, refId: u.id, x, y }] } : d)),
    }))
    setSel({ kind: 'usecase', id: u.id })
  }
  const addBoundary = (at?: { x: number; y: number }) => {
    const { x, y } = spot(at)
    const b = { id: uid(), detail: '', name: tr('システム{n}', { n: diagram.boundaries.length + 1 }), x: x - 120, y: y - 60, w: 420, h: 300 }
    editDiagram((d) => ({ ...d, boundaries: [...d.boundaries, b] }))
    setSel({ kind: 'boundary', id: b.id })
  }
  // A copy of an actor, a use case or a system boundary: an object of its own, beside the original. What was written about it
  // (the definition of a use case, its Markdown) stays with the original.
  const duplicate = (id: string) => {
    const pl = placeOf.get(id)
    if (pl) {
      const { x, y } = spot({ x: pl.x + 60, y: pl.y + 60 })
      if (pl.kind === 'actor') {
        const src = project.actors.find((a) => a.id === pl.refId)
        const a = { ...newActor(project.actors.length + 1), ...(src ? { name: tr('{name}のコピー', { name: src.name }), kind: src.kind } : {}) }
        commit((p) => ({
          ...p,
          actors: [...p.actors, a],
          diagrams: p.diagrams.map((d) => (d.type === 'usecase' && d.id === diagram.id ? { ...d, ucPlacements: [...d.ucPlacements, { kind: 'actor' as const, refId: a.id, x, y }] } : d)),
        }))
        setSel({ kind: 'actor', id: a.id })
      } else {
        const src = project.useCases.find((u) => u.id === pl.refId)
        const base = newUseCase(project.useCases)
        const u = src?.name ? { ...base, name: tr('{name}のコピー', { name: src.name }) } : base
        commit((p) => ({
          ...p,
          useCases: [...p.useCases, u],
          diagrams: p.diagrams.map((d) => (d.type === 'usecase' && d.id === diagram.id ? { ...d, ucPlacements: [...d.ucPlacements, { kind: 'usecase' as const, refId: u.id, x, y }] } : d)),
        }))
        setSel({ kind: 'usecase', id: u.id })
      }
    } else {
      const src = diagram.boundaries.find((b) => b.id === id)
      if (!src) return
      const b = { ...src, id: uid(), name: src.name ? tr('{name}のコピー', { name: src.name }) : '', x: src.x + 40, y: src.y + 40 }
      editDiagram((d) => ({ ...d, boundaries: [...d.boundaries, b] }))
      setSel({ kind: 'boundary', id: b.id })
    }
    setQuick(null)
  }
  // An actor already on the diagram gets a further placement of its own (UML allows the same actor several times).
  const placeAgain = (refId: string, at?: { x: number; y: number }) => {
    const { x, y } = spot(at)
    const id = uid()
    editDiagram((d) => ({ ...d, ucPlacements: [...d.ucPlacements, { id, kind: 'actor', refId, x, y }] }))
    setSel({ kind: 'actor', id })
  }
  const placeExisting = (value: string) => {
    const [kind, id] = value.split(':') as ['actor' | 'usecase', string]
    if (kind === 'actor' && diagram.ucPlacements.some((p) => p.refId === id)) return placeAgain(id)
    const { x, y } = spot()
    editDiagram((d) => ({ ...d, ucPlacements: [...d.ucPlacements, { kind, refId: id, x, y }] }))
    setSel({ kind, id })
  }

  const removeFromDiagram = (id: string) => {
    editDiagram((d) => {
      const gone = new Set([id])
      d.ucLinks.forEach((l) => (l.from === id || l.to === id) && gone.add(l.id))
      return { ...dropNotes(d, gone), ucPlacements: d.ucPlacements.filter((p) => nid(p) !== id), ucLinks: d.ucLinks.filter((l) => l.from !== id && l.to !== id) }
    })
    setSel(null)
    setQuick(null)
  }
  const deleteFromProject = (id: string) => {
    commit((p) => purge(p, new Set([refOf(id)])))
    setSel(null)
  }
  // The actors, use cases and memos chosen together, taken out of the project for good (a long press on one of them).
  const deleteGroup = () => {
    const ids = [...group]
    const refs = new Set(ids.filter((id) => !id.startsWith('note:')).map(refOf))
    const noteIds = new Set(ids.filter((id) => id.startsWith('note:')).map((id) => id.slice(5)))
    commit((p) => {
      const q = purge(p, refs)
      return noteIds.size ? { ...q, diagrams: q.diagrams.map((d) => (d.id === diagram.id ? { ...d, notes: d.notes.filter((n) => !noteIds.has(n.id)) } : d)) } : q
    })
    setGroup(new Set())
    setSel(null)
    setQuick(null)
  }
  const removeLink = (id: string) => {
    editDiagram((d) => ({ ...dropNotes(d, new Set([id])), ucLinks: d.ucLinks.filter((l) => l.id !== id) }))
    setSel(null)
    setQuick(null)
  }
  const removeBoundary = (id: string) => {
    editDiagram((d) => ({ ...dropNotes(d, new Set([id])), boundaries: d.boundaries.filter((b) => b.id !== id) }))
    setSel(null)
  }

  const showNoteBar = (noteId: string) => openAbove('note', noteId, noteNodeId(noteId))
  // The panel of what can be added new, in the middle of the stage (the ＋ button, Alt+Enter).
  const openAdd = () => openMiddle('pane')
  // Puts the actors and use cases in order by their lines (the sizes are what the screen measured), fits the frame around the use cases, then fits the view.
  const tidy = (o?: TidyOptions) => {
    const sizes = new Map(Object.entries(dims).map(([id, s]) => [id, { w: s.width, h: s.height }]))
    editDiagram((d) => TIDIERS.usecase.run(project, d, o, sizes) as UcDiagram)
    setTimeout(() => apiRef.current?.fit?.(), 80)
  }
  useBoardApi(apiRef, {
    tidy,
    tidyMenu: TIDIERS.usecase.menu,
    openPicker: () => setFinder((v) => !v),
    openAdd,
    addMemo: () => {
      if (sel && sel.kind !== 'boundary') return addNote(sel.id, notePos({ kind: sel.kind, id: sel.id, x: 0, y: 0, fx: 0, fy: 0 }))
      const at = middle()
      if (at) addNote(null, at)
    },
    removeChosen: (purge) => {
      if (group.size >= 2) return (purge ? deleteGroup() : removeGroup(), true)
      if (noteSel) return (noteActions.remove(noteSel), setNoteSel(null), true)
      if (!sel) return false
      if (sel.kind === 'link') return (removeLink(sel.id), true)
      if (sel.kind === 'boundary') return (removeBoundary(sel.id), true)
      return (purge ? deleteFromProject(sel.id) : removeFromDiagram(sel.id), true)
    },
  })
  // The icon bar sits above the selected actor / use case and follows it.
  const showQuickFor = (kind: 'actor' | 'usecase', id: string) => openAbove(kind, id)
  // Group selection: one icon bar above all selected nodes.
  const showGroupBar = () => openOver('group', group)
  // Lines the chosen actors, use cases and memos up (left, centre, right, top, bottom); the bubble follows them.
  const alignItems = useAlignItems(group, (moves) => {
    editDiagram((d) => ({ ...d, ucPlacements: d.ucPlacements.map((pl) => (moves.has(nid(pl)) ? { ...pl, ...moves.get(nid(pl))! } : pl)), notes: moveNotes(d.notes, moves, new Map()) }))
    setTimeout(showGroupBar, 60)
  })
  const removeGroup = () => {
    const ids = new Set([...group].filter((id) => !id.startsWith('note:')))
    const noteIds = new Set([...group].filter((id) => id.startsWith('note:')).map((id) => id.slice(5)))
    editDiagram((d) => {
      const gone = new Set(ids)
      d.ucLinks.forEach((l) => (ids.has(l.from) || ids.has(l.to)) && gone.add(l.id))
      const kept = dropNotes(d, gone)
      return {
        ...kept,
        notes: kept.notes.filter((n) => !noteIds.has(n.id)),
        ucPlacements: d.ucPlacements.filter((p) => !ids.has(nid(p))),
        ucLinks: d.ucLinks.filter((l) => !ids.has(l.from) && !ids.has(l.to)),
      }
    })
    setGroup(new Set())
    setQuick(null)
  }
  const selKey = sel?.kind === 'actor' || sel?.kind === 'usecase' ? `${sel.kind}:${sel.id}` : null
  useEffect(() => {
    if (!selKey || open) {
      setQuick((q) => (q?.kind === 'actor' || q?.kind === 'usecase' ? null : q))
      return
    }
    const [kind, id] = selKey.split(':') as ['actor' | 'usecase', string]
    const t = setTimeout(() => showQuickFor(kind, id), 60)
    return () => clearTimeout(t)
    // eslint-disable-next-line
  }, [selKey, open])
  const openEdit = (kind: NonNullable<Sel>['kind'], id: string) => {
    setSel({ kind, id })
    setQuick(null)
    setOpen(true)
  }

  // Enter opens the editor of the chosen actor or use case; Tab / Shift+Tab choose the next / previous one (in the order they were placed).
  useBoardKeys({
    enter: () => sel && openEdit(sel.kind, sel.id),
    // Space opens the bar a long press opens (a second Space closes it).
    space: () => {
      if (hold) return (setHold(null), true)
      if (!sel) return false
      return sel.kind === 'link' ? openOn('edge', sel.id, 'uclink') : openOn('node', sel.id, sel.kind)
    },
    tab: (step) => {
      const list = diagram.ucPlacements.filter((p) => dims[nid(p)])
      if (!list.length) return false
      const next =
        list[
          stepIndex(
            list.length,
            list.findIndex((p) => sel?.id === nid(p)),
            step,
          )
        ]
      setSel({ kind: next.kind, id: nid(next) })
      setGroup(new Set())
      setOpen(false)
      stage.reveal(nid(next), { x: next.x, y: next.y, ...sizeOf(nid(next)) })
      return true
    },
  })

  const paneTap = (x: number, y: number) => {
    setSel(null)
    setNoteSel(null)
    setGroup(new Set())
    setOpen(false)
    if (isDouble('pane')) openQuick('pane', '', x, y)
    else setQuick(null)
  }
  const paneTaps = usePaneTap(paneTap)

  const sizeOf = (id: string) => dims[id] ?? { width: 150, height: 64 }
  const near = (x: number, y: number) => diagram.ucPlacements.some((p) => Math.abs(p.x - x) < 110 && Math.abs(p.y - y) < 70)

  // Creates a new actor / use case next to `srcId` and draws the chosen relation from it.
  const grow = (srcId: string, what: Grow) => {
    const pl = placeOf.get(srcId)
    if (!pl) return
    let x = snap(what === 'actor' ? pl.x - 200 : pl.x + sizeOf(srcId).width + 90)
    let y = snap(pl.y)
    while (near(x, y)) y += 84
    const a = what === 'actor' ? newActor(project.actors.length + 1) : null
    const u = a ? null : newUseCase(project.useCases)
    const id = (a ?? u)!.id
    const [from, to, type]: [string, string, UcLinkType] =
      what === 'actor'
        ? [id, srcId, 'association']
        : what === 'usecase'
          ? [srcId, id, 'association']
          : what === 'include'
            ? [srcId, id, 'include']
            : what === 'extend'
              ? [id, srcId, 'extend']
              : [id, srcId, 'generalization']
    const link: UcLink = { id: uid(), detail: '', from, to, type }
    commit((p) => {
      const useCases = u ? [...p.useCases, u] : p.useCases
      return {
        ...p,
        actors: a ? [...p.actors, a] : p.actors,
        useCases: type === 'association' ? withActor(useCases, a ? id : refOf(srcId), a ? refOf(srcId) : id) : useCases,
        diagrams: p.diagrams.map((d) =>
          d.type === 'usecase' && d.id === diagram.id
            ? { ...d, ucPlacements: [...d.ucPlacements, { kind: a ? ('actor' as const) : ('usecase' as const), refId: id, x, y }], ucLinks: [...d.ucLinks, link] }
            : d,
        ),
      }
    })
    setSel({ kind: a ? 'actor' : 'usecase', id })
    setQuick(null)
  }

  const addNote = (target: string | null, at: { x: number; y: number }) => {
    noteActions.add(newNote(snap(at.x), snap(at.y), target))
    setQuick(null)
  }
  const addLink = (at: { x: number; y: number }) => {
    noteActions.add(newLinkNote(snap(at.x), snap(at.y)))
    setQuick(null)
  }
  const removeNoteTarget = (noteId: string, target: string) => {
    noteActions.unlink(noteId, target)
    setQuick(null)
  }
  const notePos = (q: NonNullable<Quick>) => {
    if (q.kind === 'pane') return { x: q.fx, y: q.fy }
    if (q.kind === 'boundary') {
      const b = diagram.boundaries.find((x) => x.id === q.id)
      return { x: (b?.x ?? 0) + (b?.w ?? 0) + 40, y: b?.y ?? 0 }
    }
    if (q.kind === 'link') {
      const l = diagram.ucLinks.find((x) => x.id === q.id)
      const a = placeOf.get(l?.from ?? '')
      const b = placeOf.get(l?.to ?? '')
      return { x: ((a?.x ?? 0) + (b?.x ?? 0)) / 2 + 60, y: ((a?.y ?? 0) + (b?.y ?? 0)) / 2 - 90 }
    }
    const pl = placeOf.get(q.id)
    return { x: (pl?.x ?? 0) + sizeOf(q.id).width + 48, y: (pl?.y ?? 0) - 40 }
  }

  const quickItems = (q: NonNullable<Quick>): IconItem[] => {
    const memo: IconItem = { key: 'memo', label: tr('メモ'), path: ICON.memo, onClick: () => addNote(q.kind === 'pane' ? null : q.id, notePos(q)) }
    const edit: IconItem = {
      key: 'edit',
      label: tr('編集'),
      path: ICON.edit,
      onClick: () => openEdit(q.kind as 'actor' | 'usecase' | 'boundary' | 'link', q.id),
    }
    const detach: IconItem = { key: 'detach', label: tr('図から外す'), path: ICON.remove, onClick: () => removeFromDiagram(q.id) }
    const g = (key: Grow, label: string, path: string): IconItem => ({ key, label, path, onClick: () => grow(q.id, key) })
    switch (q.kind) {
      case 'actor': {
        const pl = placeOf.get(q.id)
        const again: IconItem = { key: 'again', label: tr('もう一つ配置'), path: ICON.copy, onClick: () => (pl && placeAgain(pl.refId, { x: pl.x + 60, y: pl.y + 60 }), setQuick(null)) }
        return [edit, g('usecase', tr('ユースケース'), ICON.uc), again, detach]
      }
      case 'usecase':
        return [edit, g('actor', tr('アクター'), ICON.actor), g('include', tr('包含'), ICON.include), g('extend', tr('拡張'), ICON.extend), g('generalize', tr('汎化'), ICON.general), detach]
      case 'boundary':
        return [edit]
      case 'notelink':
        return [{ key: 'del', label: tr('点線を削除'), path: ICON.trash, onClick: () => removeNoteTarget(...(q.id.split(':') as [string, string])) }]
      case 'link': {
        const cur = shapeOf(diagram.ucLinks.find((l) => l.id === q.id)?.shape)
        return [
          edit,
          ...LINE_SHAPES.map<IconItem>((s) => ({
            key: `shape-${s}`,
            label: SHAPE_LABEL[s](),
            path: SHAPE_ICON[s],
            on: cur === s,
            onClick: () => editDiagram((d) => ({ ...d, ucLinks: d.ucLinks.map((l) => (l.id === q.id ? { ...l, shape: s === 'straight' ? undefined : s } : l)) })),
          })),
          {
            key: 'del',
            label: tr('削除'),
            path: ICON.trash,
            onClick: () => {
              editDiagram((d) => ({ ...dropNotes(d, new Set([q.id])), ucLinks: d.ucLinks.filter((l) => l.id !== q.id) }))
              setSel(null)
              setQuick(null)
            },
          },
        ]
      }
      default:
        return [
          { key: 'a', label: tr('アクター'), path: ICON.actor, onClick: () => (addActor({ x: q.fx, y: q.fy }), setQuick(null)) },
          { key: 'u', label: tr('ユースケース'), path: ICON.uc, onClick: () => (addUseCase({ x: q.fx, y: q.fy }), setQuick(null)) },
          ...(project.actors.length || project.useCases.length ? [{ key: 'pick', label: tr('既存から選ぶ'), path: FIND_ICON, onClick: () => (setQuick(null), setFinder(true)) }] : []),
          { key: 'b', label: tr('システム境界'), path: 'M4 5h16v14H4z', onClick: () => (addBoundary({ x: q.fx, y: q.fy }), setQuick(null)) },
          memo,
          { key: 'link', label: tr('図間リンク'), path: ICON.link, onClick: () => addLink({ x: q.fx, y: q.fy }) },
        ]
    }
  }

  const placed = new Set(diagram.ucPlacements.map((p) => p.refId))

  const nameOf = (id: string) => actorMap.get(refOf(id))?.name ?? ucMap.get(refOf(id))?.name ?? ''
  const actor = sel?.kind === 'actor' ? actorMap.get(refOf(sel.id)) : undefined
  const useCase = sel?.kind === 'usecase' ? ucMap.get(refOf(sel.id)) : undefined
  const boundary = sel?.kind === 'boundary' ? diagram.boundaries.find((b) => b.id === sel.id) : undefined
  const link = sel?.kind === 'link' ? diagram.ucLinks.find((l) => l.id === sel.id) : undefined
  const linked = useCase ? diagram.ucLinks.flatMap((l) => (l.from === sel?.id && ucMap.has(refOf(l.to)) ? [{ label: LINK_LABEL[l.type], name: ucMap.get(refOf(l.to))!.name }] : [])) : []

  return (
    <div
      className="uc-stage"
      ref={wrap}
      onPointerDownCapture={(ev) => {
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
    >
      <NoteTextProvider notes={diagram.notes}>
        <ReactFlow
          key={diagram.id}
          nodes={nodes}
          edges={allEdges}
          nodeTypes={ucNodeTypes}
          edgeTypes={ucEdgeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onConnectStart={(_, c) => dropTarget.start(c.nodeId)}
          onConnectEnd={(ev, state) => {
            dropTarget.end()
            const from = state.fromNode?.id
            const pt = 'changedTouches' in ev ? ev.changedTouches[0] : ev
            // Dropped on an actor's or a use case's body instead of one of its dots: still a line (a dot-to-dot drop connected already).
            if (from && !from.startsWith('note:')) {
              const box = boxAt(pt.clientX, pt.clientY, BOXES)?.dataset.id
              if (!state.toHandle && box && box !== from) onConnect({ source: from, target: box, sourceHandle: null, targetHandle: null })
              return
            }
            // Dragging from a memo's dot: whatever is dropped on gets a dotted line (as many as wanted).
            if (!from?.startsWith('note:')) return
            const nodeId = boxAt(pt.clientX, pt.clientY, `${BOXES}, .react-flow__node-boundary`)?.dataset.id
            const linkId = document.elementFromPoint(pt.clientX, pt.clientY)?.closest('.react-flow__edge-uclink')?.getAttribute('data-id')
            const to = nodeId ?? linkId
            if (to) noteActions.link(noteIdOf(from), to)
          }}
          onNodeClick={(ev, n) => {
            if (hasModifier(ev)) return
            setGroup(new Set())
            if (n.type === 'note') {
              setNoteSel(n.id.slice(5))
              setSel(null)
              requestAnimationFrame(() => showNoteBar(n.id.slice(5)))
              return
            }
            setNoteSel(null)
            const kind = n.type as 'actor' | 'usecase' | 'boundary'
            setSel({ kind, id: n.id })
            const dbl = isDouble(n.id)
            if (kind === 'boundary') {
              if (dbl) openQuick(kind, n.id, ev.clientX, ev.clientY)
              else setQuick(null)
            } else if (dbl) openEdit(kind, n.id)
            else if (!open) setTimeout(() => showQuickFor(kind, n.id), 0)
          }}
          onEdgeClick={(ev, e) => {
            if (e.type === 'ucnotelink' && e.data) return openQuick('notelink', `${e.data.noteId}:${e.data.targetId}`, ev.clientX, ev.clientY)
            if (e.type !== 'uclink') return
            setSel({ kind: 'link', id: e.id })
            setOpen(false)
            // One click / tap opens the icon bubble at the click (as the ER diagram does); a second one soon after opens the editor.
            if (isDouble(e.id)) openEdit('link', e.id)
            else openQuick('link', e.id, ev.clientX, ev.clientY)
          }}
          onPaneClick={(ev) => {
            // Already handled from the pointer events of a tap.
            if (paneTaps.clicked()) return
            paneTap(ev.clientX, ev.clientY)
          }}
          onMoveStart={() => setQuick(null)}
          onMoveEnd={(_, vp) => {
            viewports.current[diagram.id] = vp
            return group.size >= 2 ? requestAnimationFrame(() => showGroupBar()) : selKey && !open && requestAnimationFrame(() => showQuickFor(...(selKey.split(':') as ['actor' | 'usecase', string])))
          }}
          onNodeDragStop={(_, n) => {
            if (group.size >= 2) requestAnimationFrame(() => showGroupBar())
            else if (n.type === 'actor' || n.type === 'usecase') requestAnimationFrame(() => showQuickFor(n.type as 'actor' | 'usecase', n.id))
          }}
          onNodeDragStart={(_, n) => {
            checkpoint()
            setQuick(null)
            if (n.type !== 'note' && !group.has(n.id)) setSel({ kind: n.type as 'actor' | 'usecase' | 'boundary', id: n.id })
          }}
          {...selectionFlowProps(prefs.selectMode)}
          {...FLOW_DEFAULTS}
          deleteKeyCode={['Backspace', 'Delete']}
          {...viewportProps(viewports, diagram.id)}
        >
          <FlowBackdrop />
        </ReactFlow>
      </NoteTextProvider>
      <AddButton onClick={openAdd} />
      {(project.actors.length > 0 || project.useCases.length > 0) && <FindButton label={tr('既存を図に追加')} onClick={() => setFinder((v) => !v)} />}
      {finder && (
        <ItemPicker
          title={tr('既存を図に追加')}
          items={[
            ...project.actors.map((a) => ({
              id: `actor:${a.id}`,
              name: a.name,
              tag: tr('アクター'),
              created: project.stamps?.[a.id]?.c,
              updated: project.stamps?.[a.id]?.u,
              note: placed.has(a.id) ? tr('配置済み・もう一つ配置') : undefined,
            })),
            ...project.useCases.map((u) => ({
              id: `usecase:${u.id}`,
              name: u.name,
              sub: u.code,
              tag: tr('ユースケース'),
              created: project.stamps?.[u.id]?.c,
              updated: project.stamps?.[u.id]?.u,
              note: placed.has(u.id) ? tr('配置済み') : undefined,
            })),
          ]}
          usedIn={(v) => project.diagrams.filter((d) => d.type === 'usecase' && d.ucPlacements.some((p) => p.refId === v.split(':')[1])).length}
          onDelete={(v) => commit((p) => purge(p, new Set([v.split(':')[1]])))}
          onPick={(v) => {
            if (v.startsWith('usecase:') && placed.has(v.split(':')[1])) return
            placeExisting(v)
            setFinder(false)
          }}
          onClose={() => setFinder(false)}
        />
      )}
      {link && (
        <EdgeGrips
          key={link.id}
          stage={wrap}
          edgeId={link.id}
          centers={() => ({ from: stage.nodeCenter(link.from), to: stage.nodeCenter(link.to) })}
          nodeSelector={BOXES}
          onGrab={() => setQuick(null)}
          onMove={(end, nodeId) => reconnect(link.id, end, nodeId)}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {diagram.ucPlacements.length === 0 && diagram.boundaries.length === 0 && <div className="empty-hint">{emptyHint(true)}</div>}
      {quick?.kind === 'group' && (
        <IconBar
          x={quick.x}
          y={quick.y}
          onClose={() => setGroup(new Set())}
          paint={[...group]}
          items={[...alignItems, { key: 'remove', label: tr('{size}件を図から外す', { size: group.size }), path: 'M12 3a9 9 0 100 18 9 9 0 000-18z M8 12h8', onClick: removeGroup }]}
        />
      )}
      {hold && !hold.node && !hold.edge && <PaneHoldBar key="pane" hold={hold} onClose={() => setHold(null)} />}
      {hold?.node && group.size >= 2 && group.has(hold.node.id) && (
        <HoldBar key="group" hold={hold} label={tr('{size}件を削除', { size: group.size })} paint={[...group]} onDelete={deleteGroup} onClose={() => setHold(null)} />
      )}
      {hold && (hold.node || hold.edge) && !(hold.node && group.size >= 2 && group.has(hold.node.id)) && (
        <HoldBar
          key={`${hold.node?.id ?? hold.edge?.id}`}
          hold={hold}
          label={tr('削除')}
          memo={
            hold.node?.type === 'note' || hold.edge?.type === 'ucnotelink'
              ? undefined
              : () => addNote(hold.node?.id ?? hold.edge!.id, notePos({ kind: hold.node ? (hold.node.type as 'actor') : 'link', id: hold.node?.id ?? hold.edge!.id, x: 0, y: 0, fx: 0, fy: 0 }))
          }
          docId={hold.node?.type === 'note' || hold.edge?.type === 'ucnotelink' ? undefined : (hold.node?.id ?? hold.edge!.id)}
          extra={hold.node && hold.node.type !== 'note' ? [{ key: 'dup', label: tr('複製'), path: HOLD_ICONS.duplicate, onClick: () => duplicate(hold.node!.id) }] : undefined}
          paint={hold.node ? (hold.node.type === 'note' ? undefined : [hold.node.id]) : hold.edge!.type === 'uclink' ? [hold.edge!.id] : undefined}
          line={!!hold.edge}
          onDelete={() => {
            if (hold.node?.type === 'actor' || hold.node?.type === 'usecase') deleteFromProject(hold.node.id)
            else if (hold.node?.type === 'note') noteActions.remove(noteIdOf(hold.node.id))
            else if (hold.node?.type === 'boundary') removeBoundary(hold.node.id)
            else if (hold.edge?.type === 'ucnotelink') noteActions.unlink(...(hold.edge.id.slice(3).split(':') as [string, string]))
            else if (hold.edge?.type === 'uclink') removeLink(hold.edge.id)
          }}
          onClose={() => setHold(null)}
        />
      )}
      {quick?.kind === 'note' && <NoteBubble x={quick.x} y={quick.y} note={diagram.notes.find((n) => n.id === quick.id)} actions={noteActions} onClose={() => setQuick(null)} />}
      {quick && quick.kind !== 'group' && quick.kind !== 'note' && (
        <IconBar
          x={quick.x}
          y={quick.y}
          items={quickItems(quick)}
          paint={quick.kind === 'pane' || quick.kind === 'notelink' ? undefined : [quick.id]}
          noColor
          line={quick.kind === 'link'}
          onClose={() => setQuick(null)}
        />
      )}
      {open && actor && (
        <ActorPanel
          key={sel?.id}
          actor={actor}
          usedIn={project.diagrams.filter((d) => d.type === 'usecase' && d.ucPlacements.some((p) => p.refId === actor.id)).length}
          commit={commit}
          onRemoveFromDiagram={() => removeFromDiagram(sel!.id)}
          onDelete={() => deleteFromProject(sel!.id)}
          onClose={() => setOpen(false)}
        />
      )}
      {open && useCase && (
        <UseCasePanel
          key={useCase.id}
          useCase={useCase}
          linked={linked}
          onDefine={() => {
            setOpen(false)
            docs.show(useCase.id)
          }}
          commit={commit}
          onRemoveFromDiagram={() => removeFromDiagram(useCase.id)}
          onDelete={() => deleteFromProject(useCase.id)}
          onClose={() => setOpen(false)}
        />
      )}
      {open && boundary && (
        <BoundaryPanel
          key={boundary.id}
          boundary={boundary}
          commit={commit}
          onDelete={() => {
            editDiagram((d) => ({ ...dropNotes(d, new Set([boundary.id])), boundaries: d.boundaries.filter((b) => b.id !== boundary.id) }))
            setSel(null)
          }}
          onClose={() => setOpen(false)}
        />
      )}
      {open && link && (
        <LinkPanel
          key={link.id}
          link={link}
          from={nameOf(link.from)}
          to={nameOf(link.to)}
          allowed={allowedTypes(kindOf.get(link.from) ?? 'usecase', kindOf.get(link.to) ?? 'usecase')}
          onType={(type) => editDiagram((d) => ({ ...d, ucLinks: d.ucLinks.map((l) => (l.id === link.id ? { ...l, type } : l)) }))}
          onDetail={(detail) => editDiagram((d) => ({ ...d, ucLinks: d.ucLinks.map((l) => (l.id === link.id ? { ...l, detail } : l)) }), `link:${link.id}:detail`)}
          onSwap={() => editDiagram((d) => ({ ...d, ucLinks: d.ucLinks.map((l) => (l.id === link.id ? { ...l, from: l.to, to: l.from } : l)) }))}
          onDelete={() => {
            editDiagram((d) => ({ ...dropNotes(d, new Set([link.id])), ucLinks: d.ucLinks.filter((l) => l.id !== link.id) }))
            setSel(null)
          }}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  )
}

export function UseCaseBoard(props: BoardProps<UcDiagram>) {
  return (
    <ReactFlowProvider>
      <Board {...props} />
    </ReactFlowProvider>
  )
}
