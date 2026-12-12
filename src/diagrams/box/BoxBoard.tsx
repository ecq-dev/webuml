import type { ComponentType } from 'react'
import { containerLayer, containerOf, holdsCentre } from '../../board/containment'
import { graphBoard, type GraphSpec } from '../../board/GraphBoard'
import { tr } from '../../i18n'
import type { BoxDiagram, BoxLink, BoxNode, Diagram, Project } from '../../types'
import { boxEdgeTypes, boxNodeTypes, type BoxEnd } from './flow'
import { boxTitle, kindDef, linkDef, newBoxLink, newBoxNode, sizeOf, type BoxConfig } from './kit'
import { modelOf } from '../models'
import { boxLinkPanel, boxNodePanel } from './Panels'

// The board of a kind described by a configuration: what is particular to it goes to the shared graph board.
export function boxBoard(c: BoxConfig, Overlay?: GraphSpec<BoxNode, BoxLink>['Overlay']) {
  const round = (n: BoxNode | undefined): BoxEnd => {
    const k = n && kindDef(c, n.kind)
    if (k?.edge) return k.edge
    return k?.shape === 'circle' || k?.shape === 'final' || k?.shape === 'ellipse' || k?.shape === 'diamond' ? 'round' : 'box'
  }
  const spec: GraphSpec<BoxNode, BoxLink> = {
    nodesKey: 'nodes',
    edgesKey: 'links',
    nodeType: 'bx',
    edgeType: 'bxlink',
    noteEdgeType: 'bxnotelink',
    nodeTypes: boxNodeTypes,
    edgeTypes: boxEdgeTypes,
    kindOf: (n) => n.kind,
    rfNode: (n, o) => {
      const k = kindDef(c, n.kind)
      const holds = !!k.holds && n.w > 0 && o.nodes.some((m) => m.id !== n.id && holdsCentre(n, m, sizeOf(c, m)))
      const project: Pick<Project, 'diagrams'> = o.project
      const base = {
        id: n.id,
        type: 'bx',
        position: { x: n.x, y: n.y },
        data: { node: n, def: k, title: boxTitle(c, project, n), preview: c.preview?.(project, n) ?? [], holds, onResizeStart: o.checkpoint },
        selected: o.selected,
      }
      if (n.w <= 0) return { ...base, measured: o.measured }
      // `measured` is given too: without it React Flow forgets where the handles are each time the box is rebuilt (a drag), and the lines to it vanish until the diagram is opened again.
      const sized = { ...base, width: n.w, height: n.h, measured: { width: n.w, height: n.h } }
      // A box that holds others lies behind them; only its head and grip take the pointer (see .bx-container).
      return holds ? { ...sized, zIndex: containerLayer(n), className: 'bx-container', dragHandle: '.bx-head' } : sized
    },
    containers: { size: (n) => (kindDef(c, n.kind).holds && n.w > 0 ? { width: n.w, height: n.h } : undefined), resized: (_n, s) => ({ w: Math.round(s.width), h: Math.round(s.height) }) },
    lineShapes: true,
    rfEdge: (l, a, b, selected, _i, d) => ({
      id: l.id,
      source: l.from,
      target: l.to,
      type: 'bxlink',
      data: { link: l, def: linkDef(c, l.type), fromRound: round(a), toRound: round(b), parallel: (d as BoxDiagram).links.some((x) => x.from === l.to && x.to === l.from) },
      selected,
    }),
    selfLoops: c.selfLoops,
    size: c.size,
    makeNode: (kind, existing, x, y) => newBoxNode(c, existing.filter((n) => n.kind === kind).length + 1, kind, x, y),
    makeEdge: (from, to, how) => newBoxLink(c, from, to, how),
    // A line out of a decision of a flowchart is named by its answer: the first "はい", the second "いいえ" (the user may change it).
    connectAs: (edges, from, _to, current, nodes) => {
      if (c.type !== 'flowchart' || current) return {}
      const n = nodes?.find((x) => x.id === from)
      return n?.kind === 'decision' ? { label: [tr('はい'), tr('いいえ')][edges.filter((l) => l.from === from).length] ?? '' } : {}
    },
    canConnect: (edges, from, to) => !edges.some((l) => l.from === from && l.to === to),
    swap: (l) => ({ from: l.to, to: l.from, fromEnd: l.toEnd, toEnd: l.fromEnd }),
    paneKinds: c.kinds.map((k) => ({ kind: k.key, label: k.label, icon: k.icon })),
    grows: (n) => {
      const place = (kind: string) => (s: { x: number; y: number }, size: { width: number; height: number }) => {
        const own = sizeOf(c, { ...n, kind })
        return c.growDown?.(n, kind) ? { x: s.x + size.width / 2 - own.width / 2, y: s.y + size.height + 70 } : { x: s.x + size.width + 100, y: s.y }
      }
      if (c.follows)
        return c.follows(n).map((f) => {
          const kind = typeof f === 'string' ? f : f.kind
          const how = typeof f === 'string' ? undefined : f.how
          const arrow = typeof f === 'string' ? ('out' as const) : (f.arrow ?? ('out' as const))
          const down = c.growDown?.(n, kind)
          return {
            key: `next-${kind}${how ? '-' + how : ''}`,
            label: tr('{kind}をつなげて追加', { kind: kindDef(c, kind).label }),
            icon: kindDef(c, kind).icon,
            kind,
            place: place(kind),
            step: down ? { x: 220, y: 0 } : { x: 0, y: 100 },
            arrow,
            ...(how ? { how } : {}),
          }
        })
      const next = kindDef(c, c.next?.(n) ?? n.kind)
      return [{ key: 'next', label: tr('つなげて追加'), icon: next.icon, kind: next.key, place: (s, size) => ({ x: s.x + size.width + 100, y: s.y }), step: { x: 0, y: 100 }, arrow: 'out' as const }]
    },
    // A commit settles on the line of the branch it was dropped on.
    settle: (n, all) => {
      if (!kindDef(c, n.kind).onLane) return {}
      const size = sizeOf(c, n)
      const lane = containerOf(all, n, size, (x) => kindDef(c, x.kind).shape === 'lane')
      return lane ? { y: Math.round(lane.y + lane.h / 2 - size.height / 2) } : {}
    },
    // A branch line adds the commits that lie on it, one after another, and the next branch below it.
    actions: (n, { diagram, edit, project, commit, openDiagram }) => {
      // A screen that points to a layout diagram: its icon goes there, or makes the diagram (named after the screen) and points to it.
      const to = kindDef(c, n.kind).linkTo
      if (to?.opens) {
        const type = to.types[0]
        const model = modelOf(type)
        if (!model) return []
        const linked = n.link?.diagram && project.diagrams.some((d) => d.id === n.link?.diagram) ? n.link.diagram : undefined
        return [
          {
            key: 'layout',
            label: linked ? tr('レイアウトを開く') : tr('レイアウトを作る'),
            icon: model.icon,
            run: () => {
              if (linked) return openDiagram(linked)
              const made = model.create(n.name || kindDef(c, n.kind).label)
              commit((p) => ({
                ...p,
                diagrams: ([...p.diagrams, made] as Diagram[]).map((d) =>
                  d.id === diagram.id ? ({ ...d, nodes: (d as BoxDiagram).nodes.map((x) => (x.id === n.id ? { ...x, link: { diagram: made.id } } : x)) } as Diagram) : d,
                ),
              }))
              openDiagram(made.id)
            },
          },
        ]
      }
      if (kindDef(c, n.kind).shape !== 'lane') return []
      const nodes: BoxNode[] = (diagram as BoxDiagram).nodes
      const commitKind = c.kinds.find((x) => x.onLane)
      if (!commitKind) return []
      const add = (made: BoxNode) => edit((d: BoxDiagram) => ({ ...d, nodes: [...d.nodes, made] }))
      return [
        {
          key: 'commit',
          label: tr('コミットを追加'),
          icon: commitKind.icon,
          run: () => {
            const on = nodes.filter((m) => m.id !== n.id && holdsCentre(n, m, sizeOf(c, m)))
            const at = Math.max(n.x + 130, ...on.map((m) => m.x + sizeOf(c, m).width + 70))
            const size = commitKind.size ?? c.size
            add(newBoxNode(c, on.length + 1, commitKind.key, Math.round(at), Math.round(n.y + n.h / 2 - size.height / 2)))
          },
        },
        {
          key: 'lane',
          label: tr('ブランチ(横線)を追加'),
          icon: kindDef(c, n.kind).icon,
          run: () => add(newBoxNode(c, nodes.filter((m) => m.kind === n.kind).length + 1, n.kind, n.x, n.y + n.h + 16)),
        },
      ]
    },
    opens: (n) => (kindDef(c, n.kind).linkTo?.opens ? n.link?.diagram : undefined),
    editable: () => true,
    name: (n) => n.name || kindDef(c, n.kind).label,
    hint: c.hint,
    NodePanel: boxNodePanel(c),
    EdgePanel: boxLinkPanel(c),
    ...(Overlay ? { Overlay } : {}),
  }
  return graphBoard<BoxDiagram, BoxNode, BoxLink>(spec) as ComponentType<any>
}
