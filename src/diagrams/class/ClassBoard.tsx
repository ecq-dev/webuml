import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { forText } from '../../board/keys'
import { useItemKeys } from '../../board/itemKeys'
import { createPortal } from 'react-dom'
import { IconBar, type IconItem } from '../../board/IconBar'
import type { BoardProps } from '../types'
import { graphBoard, type GraphGrow, type GraphSpec } from '../../board/GraphBoard'
import { tr } from '../../i18n'
import type { ClassBox, ClassDiagram, ClassKind, ClassPackage, ClassRelation } from '../../types'
import { classEdgeTypes, classNodeTypes, MemberContext, type MemberRef, type MemberSel } from './flow'
import { dropMember, insertAfter, membersOf, moveMember, removeMember, withMembers, type Member, type MemberKind } from './rows'
import { alignIds, newClassBox, newPackage, newRelation, packageOf } from './model'
import { MemberBubble } from './MemberBubble'
import { ClassPanel, PackagePanel, PRIMITIVES, RelationPanel } from './Panels'
import { ClassTools } from './Tools'
import { placeClass, projectClasses, propagateClasses, purgeClass } from './shared'

// The class diagram's board: what is particular to it, handed to the shared graph board.

const ICON = {
  cls: 'M4 4h16v16H4z M4 9.5h16 M4 15h16',
  iface: 'M12 5a3 3 0 100 6 3 3 0 000-6z M12 11v9 M7 20h10',
  enum: 'M5 6h14 M5 12h14 M5 18h14 M2 6h.01 M2 12h.01 M2 18h.01',
  inherit: 'M12 4l6 8H6z M12 12v8',
  assoc: 'M3 12h18 M16 8l5 4-5 4',
  implement: 'M12 4l6 8H6z M12 12v3 M12 17v3',
  attr: 'M3 5h18v8H3z M12 15v6 M9 18h6',
  op: 'M3 11h18v8H3z M12 3v6 M9 6h6',
}

const GROWS: GraphGrow<ClassBox>[] = [
  {
    key: 'subclass',
    label: tr('子クラス(継承)'),
    icon: ICON.inherit,
    kind: 'class',
    place: (s, size) => ({ x: s.x, y: s.y + size.height + 90 }),
    step: { x: 200, y: 0 },
    arrow: 'in',
    how: 'inheritance',
  },
  { key: 'associate', label: tr('関連クラス'), icon: ICON.assoc, kind: 'class', place: (s, size) => ({ x: s.x + size.width + 100, y: s.y }), step: { x: 0, y: 120 }, arrow: 'out', how: 'association' },
  {
    key: 'implement',
    label: tr('インターフェース(実現)'),
    icon: ICON.implement,
    kind: 'interface',
    place: (s) => ({ x: s.x, y: s.y - 180 }),
    step: { x: 200, y: 0 },
    arrow: 'out',
    how: 'realization',
  },
]

// The member last copied (in any class diagram): the class icons offer to paste it.
let memberClip: { kind: MemberKind; text: string } | null = null

const PKG_ICON = 'M3 7h7l2 2h9v10H3z'

const spec: GraphSpec<ClassBox, ClassRelation, ClassPackage> = {
  frames: {
    key: 'packages',
    type: 'pkg',
    rfNode: (p, o) => ({
      id: p.id,
      type: 'pkg',
      position: { x: p.x, y: p.y },
      width: p.w,
      height: p.h,
      zIndex: -1,
      dragHandle: '.cls-pkg-title',
      data: { pkg: p, onResizeStart: o.onResizeStart },
      selected: o.selected,
    }),
    make: newPackage,
    paneKind: { kind: 'package', label: tr('パッケージ'), icon: PKG_ICON },
    carries: (p, n, size) => packageOf([p], n, size) !== undefined,
    Panel: PackagePanel,
  },
  Tools: ClassTools,
  shared: {
    list: (p) => projectClasses(p).map(({ box, diagrams }) => ({ id: box.id, name: box.name, sub: box.kind === 'class' ? undefined : box.kind, kind: box.kind, diagrams })),
    place: placeClass,
    purge: purgeClass,
  },
  copyOf: (c) => ({ name: c.name ? `${c.name}Copy` : '', memberIds: { attributes: alignIds(c.attributes, undefined), operations: alignIds(c.operations, undefined) } }),
  nodesKey: 'classes',
  edgesKey: 'relations',
  nodeType: 'class',
  edgeType: 'classrel',
  noteEdgeType: 'classnotelink',
  nodeTypes: classNodeTypes,
  edgeTypes: classEdgeTypes,
  rfNode: (c, o) => ({
    id: c.id,
    type: 'class',
    position: { x: c.x, y: c.y },
    data: { box: c, show: (o.diagram as ClassDiagram).show, setFold: (fold: boolean) => o.edit((d: ClassDiagram) => ({ ...d, classes: d.classes.map((x) => (x.id === c.id ? { ...x, fold } : x)) })) },
    selected: o.selected,
    measured: o.measured,
  }),
  lineShapes: true,
  rfEdge: (r, _a, _b, selected, _i, _d, edit) => ({
    id: r.id,
    source: r.from,
    target: r.to,
    type: 'classrel',
    data: { rel: r, setBend: (bend: ClassRelation['bend']) => edit((d: ClassDiagram) => ({ ...d, relations: d.relations.map((x) => (x.id === r.id ? { ...x, bend } : x)) })) },
    selected,
  }),
  size: { width: 180, height: 90 },
  makeNode: (kind, existing, x, y) => newClassBox(existing.length + 1, kind as ClassKind, x, y),
  makeEdge: (from, to, how) => newRelation(from, to, (how as ClassRelation['type']) ?? 'association'),
  // A second plain association between the same two classes (either way round) adds nothing.
  canConnect: (edges, from, to) => !edges.some((r) => r.type === 'association' && ((r.from === from && r.to === to) || (r.from === to && r.to === from))),
  swap: (r) => ({ from: r.to, to: r.from, fromMult: r.toMult, toMult: r.fromMult, fromRole: r.toRole, toRole: r.fromRole }),
  paneKinds: [
    { kind: 'class', label: tr('クラス'), icon: ICON.cls },
    { kind: 'interface', label: tr('インターフェース'), icon: ICON.iface },
    { kind: 'enum', label: tr('列挙型'), icon: ICON.enum },
  ],
  grows: () => GROWS,
  // The class's own members, as an ER table's columns: one icon adds an attribute, another an operation (an enum has values only).
  actions: (c) => [
    {
      key: 'addAttr',
      label: c.kind === 'enum' ? tr('値を追加') : tr('属性を追加'),
      icon: ICON.attr,
      run: () => window.dispatchEvent(new CustomEvent('cls-member-add', { detail: { boxId: c.id, kind: 'attributes' } })),
    },
    ...(c.kind === 'enum'
      ? []
      : [{ key: 'addOp', label: tr('操作を追加'), icon: ICON.op, run: () => window.dispatchEvent(new CustomEvent('cls-member-add', { detail: { boxId: c.id, kind: 'operations' } })) }]),
    // A copied member goes into any class (at the end of its attributes or operations), as a copied column into any table.
    ...(memberClip && (c.kind !== 'enum' || memberClip.kind === 'attributes')
      ? [
          {
            key: 'paste',
            label: tr('貼り付け'),
            icon: MEMBER_ICON.paste,
            run: () => window.dispatchEvent(new CustomEvent('cls-member-add', { detail: { boxId: c.id, kind: memberClip!.kind, text: memberClip!.text } })),
          },
        ]
      : []),
  ],
  editable: () => true,
  name: (c) => c.name,
  hint: tr('空いている所をダブルクリックすると、クラスやインターフェースを追加するアイコンが出ます'),
  NodePanel: ({ node, ...p }) => <ClassPanel box={node} {...p} />,
  EdgePanel: ({ edge, ...p }) => <RelationPanel rel={edge} {...p} />,
}

const Inner = graphBoard<ClassDiagram, ClassBox, ClassRelation, ClassPackage>(spec)

const MEMBER_ICON = {
  edit: 'M4 20h4L19 9l-4-4L4 16z M13 7l4 4',
  copy: 'M9 9h11v11H9z M5 15V4h11',
  paste: 'M9 4h6v3H9z M7 5.5H5v15h14v-15h-2 M9 13h6 M12 10v6',
  up: 'M12 19V5 M6 11l6-6 6 6',
  down: 'M12 5v14 M6 13l6 6 6-6',
  add: 'M3 5h18v14H3z M3 10h18 M12 12.5v5 M9.5 15h5',
  trash: 'M5 7h14 M10 7V4h4v3 M7 7l1 13h8l1-13',
}

// x, y: the row (the edit bubble goes under it); bx, by: the top of its class (the icons go above that, as for a class that is chosen, so no member is hidden).
type Chosen = MemberRef & { editing: boolean; x: number; y: number; bx: number; by: number; stage: HTMLElement }
const place = (el: Element, stage: HTMLElement) => {
  const r = el.getBoundingClientRect()
  const n = el.closest('.react-flow__node')?.getBoundingClientRect() ?? r
  const s = stage.getBoundingClientRect()
  return { x: r.left - s.left, y: r.top - s.top, bx: n.left - s.left + 24, by: n.top - s.top }
}

// A class lies on several diagrams as one class: what is edited in one is kept in the others (see ./shared.ts).
// A member (an attribute or an operation) is chosen on its own, as a table column is on an ER diagram: it can be edited, copied (and pasted into
// any class), moved (with the icons, Shift+Up / Down, or by dragging), coloured and removed. The keys are those of the ER diagram's columns.
export function ClassBoard(props: BoardProps<ClassDiagram>) {
  const { commit, live, diagram } = props
  const wrapped = useMemo(
    () => ({
      commit: ((fn, key) => commit((p) => propagateClasses(p, fn(p)), key)) as BoardProps<ClassDiagram>['commit'],
      live: ((fn) => live((p) => propagateClasses(p, fn(p)))) as BoardProps<ClassDiagram>['live'],
    }),
    [commit, live],
  )
  const [row, setRow] = useState<Chosen | null>(null)
  const [over, setOver] = useState<string | null>(null)
  // The member that was copied (kept for pasting into any class).
  const [clip, setClip] = useState(memberClip)
  const [toast, setToast] = useState('')
  const rowRef = useRef(row)
  rowRef.current = row
  const diagramRef = useRef(diagram)
  diagramRef.current = diagram
  useEffect(() => setRow(null), [diagram.id])
  // A press anywhere else lets go of the member.
  useEffect(() => {
    if (!row) return
    const away = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.('.cls-line.sel, .quick, .col-bubble')) setRow(null)
    }
    document.addEventListener('pointerdown', away, true)
    return () => document.removeEventListener('pointerdown', away, true)
  }, [row])
  // The icons follow the member when it moves (up, down, a new line above it).
  useLayoutEffect(() => {
    if (!row) return
    const el = row.stage.querySelector(`[data-member="${CSS.escape(row.id)}"]`)
    if (!el) return
    const p = place(el, row.stage)
    if (Math.abs(p.x - row.x) > 1 || Math.abs(p.y - row.y) > 1 || Math.abs(p.by - row.by) > 1) setRow({ ...row, ...p })
  })

  const edit = (boxId: string, kind: MemberKind, fn: (list: Member[]) => Member[], key?: string) =>
    wrapped.commit(
      (p) => ({
        ...p,
        diagrams: p.diagrams.map((d) => (d.id === diagram.id && d.type === 'class' ? { ...d, classes: d.classes.map((c) => (c.id === boxId ? withMembers(c, kind, fn(membersOf(c, kind))) : c)) } : d)),
      }),
      key,
    )
  const listOf = (r: MemberRef) => {
    const c = diagramRef.current.classes.find((x) => x.id === r.boxId)
    return c ? membersOf(c, r.kind) : []
  }
  // Every member of the class in the order they are shown.
  const allOf = (boxId: string): MemberRef[] => {
    const c = diagramRef.current.classes.find((x) => x.id === boxId)
    return c
      ? [...membersOf(c, 'attributes').map((m) => ({ boxId, kind: 'attributes' as const, id: m.id })), ...membersOf(c, 'operations').map((m) => ({ boxId, kind: 'operations' as const, id: m.id }))]
      : []
  }
  const flash = (t: string) => {
    setToast(t)
    window.setTimeout(() => setToast(''), 1800)
  }
  const copy = (r: MemberRef) => {
    const m = listOf(r).find((x) => x.id === r.id)
    if (!m) return
    memberClip = { kind: r.kind, text: m.text }
    setClip(memberClip)
    navigator.clipboard?.writeText(m.text).catch(() => {})
    flash(tr('メンバーをコピーしました: {n}', { n: m.text }))
  }
  // After the chosen member, or at the end of the class when none is chosen there; a member can only go into the same list (attributes or operations).
  const paste = (r: MemberRef) => {
    if (!clip) return
    const kind = clip.kind
    const after = r.kind === kind ? r.id : null
    const made = insertAfter(listOf({ ...r, kind }), after, clip.text)
    edit(r.boxId, kind, () => made.list)
    setRow((cur) => (cur ? { ...cur, kind, id: made.made.id, editing: false } : cur))
  }
  const add = (r: MemberRef) => {
    const made = insertAfter(listOf(r), r.id, r.kind === 'attributes' ? '+name: Type' : '+method()')
    edit(r.boxId, r.kind, () => made.list)
    setRow((cur) => (cur ? { ...cur, id: made.made.id, editing: true } : cur))
  }
  const remove = (r: MemberRef) => {
    const all = allOf(r.boxId)
    const i = all.findIndex((x) => x.id === r.id)
    const next = all[i + 1] ?? all[i - 1]
    edit(r.boxId, r.kind, (l) => removeMember(l, r.id))
    setRow((cur) => (cur && next ? { ...cur, ...next, editing: false } : null))
  }
  const move = (r: MemberRef, delta: -1 | 1) => edit(r.boxId, r.kind, (l) => moveMember(l, r.id, delta))

  const ctx = useMemo<MemberSel>(
    () => ({
      sel: row ? { boxId: row.boxId, kind: row.kind, id: row.id, editing: row.editing } : null,
      over,
      choose: (ref, el) => {
        if (dragged.current) return
        const stage = el.closest('.uc-stage') as HTMLElement | null
        if (!stage) return
        props.apiRef.current?.deselect?.()
        setRow({ ...ref, editing: false, stage, ...place(el, stage) })
      },
      press: (ref, e) => {
        const startY = e.clientY
        let moved = false
        let target: string | null = null
        const onMove = (ev: PointerEvent) => {
          if (!moved && Math.abs(ev.clientY - startY) < 5) return
          moved = true
          const hit = (document.elementFromPoint(ev.clientX, ev.clientY) as Element | null)?.closest('[data-member]') as HTMLElement | null
          const id = hit?.dataset.member
          target = id && id !== ref.id && listOf(ref).some((m) => m.id === id) ? id : null
          setOver(target)
        }
        const onUp = () => {
          window.removeEventListener('pointermove', onMove)
          window.removeEventListener('pointerup', onUp)
          setOver(null)
          if (!moved) return
          // The click that ends a drag must not choose again.
          dragged.current = true
          window.setTimeout(() => (dragged.current = false), 0)
          if (target) edit(ref.boxId, ref.kind, (l) => dropMember(l, ref.id, target!))
        }
        window.addEventListener('pointermove', onMove)
        window.addEventListener('pointerup', onUp)
      },
      stop: () => setRow(null),
    }),
    // eslint-disable-next-line
    [row, over, diagram, clip],
  )
  const dragged = useRef(false)

  // The class's own icons (属性を追加 / 操作を追加): a new member, chosen and opened for editing.
  useEffect(() => {
    const onAdd = (e: Event) => {
      const { boxId, kind, text } = (e as CustomEvent<{ boxId: string; kind: MemberKind; text?: string }>).detail
      const stage = document.querySelector(`.react-flow__node[data-id="${CSS.escape(boxId)}"]`)?.closest('.uc-stage') as HTMLElement | null
      const c = diagramRef.current.classes.find((x) => x.id === boxId)
      if (!stage || !c) return
      const made = insertAfter(membersOf(c, kind), null, text ?? (kind === 'attributes' ? (c.kind === 'enum' ? 'VALUE' : '+name: Type') : '+method(): void'))
      // A folded class, or a view that hides this kind of member, would hide the new line: it is opened so that what was added can be seen.
      const hidden = c.fold || diagramRef.current.show === 'name' || (kind === 'operations' && diagramRef.current.show === 'attrs')
      wrapped.commit((p) => ({
        ...p,
        diagrams: p.diagrams.map((d) =>
          d.id === diagramRef.current.id && d.type === 'class'
            ? { ...d, show: hidden && d.show !== 'all' ? 'all' : d.show, classes: d.classes.map((x) => (x.id === boxId ? { ...withMembers(x, kind, made.list), fold: false } : x)) }
            : d,
        ),
      }))
      props.apiRef.current?.deselect?.()
      // Until the new line is on the board, the editor goes beside the class (not into the corner).
      const at = place(document.querySelector(`.react-flow__node[data-id="${CSS.escape(boxId)}"]`)!, stage)
      // A pasted member is chosen (as a pasted column is); a new one is opened for editing.
      setRow({ boxId, kind, id: made.made.id, editing: text === undefined, ...at, stage })
    }
    window.addEventListener('cls-member-add', onAdd)
    return () => window.removeEventListener('cls-member-add', onAdd)
    // eslint-disable-next-line
  }, [diagram])

  // Ctrl+V with a class chosen (and no member): the copied member goes into it, as a copied column into a chosen table.
  useEffect(() => {
    if (row || !clip) return
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'v' || forText(e)) return
      const chosen = document.querySelectorAll<HTMLElement>('.react-flow__node-class.selected')
      const boxId = chosen.length === 1 ? chosen[0].dataset.id : undefined
      const c = boxId && diagramRef.current.classes.find((x) => x.id === boxId)
      if (!c || (c.kind === 'enum' && clip.kind !== 'attributes')) return
      e.preventDefault()
      window.dispatchEvent(new CustomEvent('cls-member-add', { detail: { boxId, kind: clip.kind, text: clip.text } }))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [row, clip])

  // The keys of a chosen member, the same as an ER column's and a lifeline's state's (../../board/itemKeys).
  const chosen: MemberRef | null = row ? { boxId: row.boxId, kind: row.kind, id: row.id } : null
  useItemKeys(!!row && !row.editing, {
    choose: (step) => {
      if (!row || !chosen) return
      const all = allOf(chosen.boxId)
      const next = all[all.findIndex((x) => x.id === chosen.id) + step]
      if (next) setRow({ ...row, ...next })
    },
    move: (step) => chosen && move(chosen, step),
    edit: () => row && setRow({ ...row, editing: true }),
    add: () => chosen && add(chosen),
    remove: () => chosen && remove(chosen),
    copy: () => chosen && copy(chosen),
    paste: clip ? () => chosen && paste(chosen) : undefined,
    release: () => setRow(null),
  })

  const items: IconItem[] =
    row && !row.editing
      ? [
          { key: 'edit', label: tr('編集'), path: MEMBER_ICON.edit, onClick: () => setRow({ ...row, editing: true }) },
          { key: 'copy', label: tr('コピー'), path: MEMBER_ICON.copy, onClick: () => copy(row) },
          ...(clip ? [{ key: 'paste', label: tr('貼り付け'), path: MEMBER_ICON.paste, onClick: () => paste(row) }] : []),
          { key: 'up', label: tr('上へ'), path: MEMBER_ICON.up, onClick: () => move(row, -1) },
          { key: 'down', label: tr('下へ'), path: MEMBER_ICON.down, onClick: () => move(row, 1) },
          { key: 'add', label: tr('メンバー追加'), path: MEMBER_ICON.add, onClick: () => add(row) },
          { key: 'del', label: tr('削除'), path: MEMBER_ICON.trash, onClick: () => remove(row) },
        ]
      : []
  return (
    <MemberContext.Provider value={ctx}>
      <Inner {...props} {...wrapped} />
      {row && !row.editing && createPortal(<IconBar x={row.bx} y={row.by} items={items} paint={[row.id]} fillOnly onClose={() => setRow(null)} />, row.stage)}
      {row &&
        row.editing &&
        (() => {
          const c = diagram.classes.find((x) => x.id === row.boxId)
          const all = allOf(row.boxId)
          const i = all.findIndex((x) => x.id === row.id)
          const m = c ? membersOf(c, row.kind).find((x) => x.id === row.id) : null
          if (!c || !m) return null
          const types = [...new Set([...diagram.classes.map((x) => x.name.trim()).filter(Boolean), ...PRIMITIVES])]
          return createPortal(
            <MemberBubble
              key={row.id}
              text={m.text}
              kind={row.kind}
              enumValue={c.kind === 'enum' && row.kind === 'attributes'}
              title={c.name}
              at={i}
              total={all.length}
              x={row.x}
              y={row.y + 26}
              bounds={{ w: row.stage.clientWidth, h: row.stage.clientHeight }}
              types={types}
              onChange={(text) => edit(row.boxId, row.kind, (l) => l.map((x) => (x.id === row.id ? { ...x, text } : x)), `mem:${row.id}`)}
              onNavigate={(step) => {
                const next = all[i + step]
                if (next) setRow({ ...row, ...next })
              }}
              onAdd={() => add(row)}
              onClose={() => {
                // Closing the editor (Esc, Enter) leaves the class chosen, as a table is on an ER diagram.
                setRow(null)
                props.apiRef.current?.select?.(row.boxId)
              }}
            />,
            row.stage,
          )
        })()}
      {toast &&
        createPortal(
          <div className="toast" role="status">
            {toast}
          </div>,
          row?.stage ?? document.body,
        )}
    </MemberContext.Provider>
  )
}
