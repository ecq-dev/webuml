import { describe, expect, it } from 'vitest'
import { runTool } from '../ai/tools'
import { newProject } from '../project'
import type { DeploymentDiagram, ErDiagram, UcDiagram } from '../types'
import { modelOf } from './models'
import { KIND_LIST } from './index'
import { TIDIERS } from './tidyKinds'
import { layered, tidyClass, tidyDeployment, tidyEr, tidyState, tidyUc } from './tidy'
import { newClassBox, newClassDiagram, newRelation } from './class/model'
import { newStateDiagram, newStateNode, newTransition } from './state/model'

const overlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

describe('layered', () => {
  it('puts connected boxes in layers along the lines, and the loose ones in a grid under them', () => {
    const at = layered(
      [
        { id: 'a', w: 100, h: 50 },
        { id: 'b', w: 100, h: 50 },
        { id: 'c', w: 100, h: 50 },
        { id: 'x', w: 100, h: 50 },
      ],
      [
        { from: 'a', to: 'b' },
        { from: 'a', to: 'c' },
      ],
      { dir: 'LR', nodesep: 20, ranksep: 60 },
    )
    expect(at.get('a')!.x).toBeLessThan(at.get('b')!.x)
    expect(at.get('b')!.x).toBe(at.get('c')!.x)
    expect(at.get('x')!.y).toBeGreaterThan(Math.max(at.get('a')!.y, at.get('b')!.y, at.get('c')!.y))
  })
})

describe('a new diagram is put in order by the tools', () => {
  it('er_apply tidies an empty diagram, not one that already has tables', () => {
    const tables = ['a', 'b', 'c'].map((n, i) => ({
      physical: n,
      columns: [{ physical: 'id', type: 'INT', pk: true }, ...(i ? [{ physical: 'p', type: 'INT' }] : [])],
      ...(i ? { foreign_keys: [{ columns: ['p'], ref_table: 'a', ref_columns: ['id'] }] } : {}),
    }))
    const r = runTool(newProject('x'), 'er_apply', { diagram: 'ER図1', tables })
    expect(JSON.parse(r.output).laid_out).toBe(true)
    const d = r.project.diagrams[0] as ErDiagram
    const a = r.project.entities.find((e) => e.physicalName === 'a')!.id
    expect(d.placements.find((q) => q.entityId === a)!.x).toBe(40)
    const moved = { ...r.project, diagrams: [{ ...d, placements: d.placements.map((q) => ({ ...q, x: 999, y: 999 })) }] }
    const again = runTool(moved as never, 'er_apply', { diagram: 'ER図1', tables: [{ physical: 'd', columns: [{ physical: 'id', type: 'INT' }] }] })
    expect(JSON.parse(again.output).laid_out).toBeUndefined()
    expect((again.project.diagrams[0] as ErDiagram).placements.find((q) => q.entityId === a)!.x).toBe(999)
  })
  it('usecase_apply tidies a new use case diagram', () => {
    const p = runTool(newProject('x'), 'create_diagram', { type: 'usecase', name: 'u' }).project
    const r = runTool(p, 'usecase_apply', { diagram: 'u', actors: [{ name: '客' }], use_cases: [{ name: '買う', primary_actor: '客' }] })
    expect(JSON.parse(r.output).laid_out).toBe(true)
  })
})

describe('tidy diagrams', () => {
  it('ER: no table lies on another, and a child stands after its parent', () => {
    const tables = ['a', 'b', 'c', 'd', 'e', 'f'].map((n, i) => ({
      physical: n,
      columns: [{ physical: 'id', type: 'INT', pk: true }, ...(i > 0 ? [{ physical: 'p_id', type: 'INT' }] : [])],
      ...(i > 0 ? { foreign_keys: [{ columns: ['p_id'], ref_table: i > 2 ? 'b' : 'a', ref_columns: ['id'] }] } : {}),
    }))
    const p = runTool(newProject('x'), 'er_apply', { diagram: 'ER図1', tables }).project
    const d = tidyEr(p, p.diagrams[0] as ErDiagram)
    const boxes = d.placements.map((pl) => ({ x: pl.x, y: pl.y, w: 240, h: 100 }))
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlap(boxes[i], boxes[j])).toBe(false)
    const a = p.entities.find((e) => e.physicalName === 'a')!.id
    const b = p.entities.find((e) => e.physicalName === 'b')!.id
    expect(d.placements.find((q) => q.entityId === a)!.x).toBeLessThan(d.placements.find((q) => q.entityId === b)!.x)
    expect(d.relations).toEqual((p.diagrams[0] as ErDiagram).relations)
  })

  it('use case: people left, use cases in the middle, external systems right, the frame around the use cases', () => {
    let p = runTool(newProject('x'), 'create_diagram', { type: 'usecase', name: 'u' }).project
    p = runTool(p, 'usecase_apply', {
      diagram: 'u',
      boundary: 'シス',
      actors: [{ name: '客' }, { name: '決済', kind: 'system' }],
      use_cases: [
        { name: '注文する', primary_actor: '客', secondary_actors: ['決済'] },
        { name: '支払う', primary_actor: '客' },
        { name: '履歴を見る', primary_actor: '客' },
      ],
      links: [{ from: '注文する', to: '支払う', type: 'include' }],
    }).project
    const d = tidyUc(p, p.diagrams.find((x) => x.type === 'usecase') as UcDiagram)
    const at = (name: string) => {
      const id = [...p.actors, ...p.useCases].find((x) => x.name === name)!.id
      return d.ucPlacements.find((q) => q.refId === id)!
    }
    expect(at('客').x).toBeLessThan(at('注文する').x)
    expect(at('決済').x).toBeGreaterThan(at('注文する').x)
    const f = d.boundaries[0]
    for (const n of ['注文する', '支払う', '履歴を見る']) {
      expect(at(n).x).toBeGreaterThanOrEqual(f.x)
      expect(at(n).y).toBeGreaterThanOrEqual(f.y)
      expect(at(n).x).toBeLessThan(f.x + f.w)
    }
    expect(d.ucLinks).toEqual((p.diagrams.find((x) => x.type === 'usecase') as UcDiagram).ucLinks)
    // Top to bottom: the people above the row of use cases, the systems below; all of it inside the frame's reach.
    const v = tidyUc(p, p.diagrams.find((x) => x.type === 'usecase') as UcDiagram, undefined, { dir: 'TB' })
    const vt = (name: string) => v.ucPlacements.find((q) => q.refId === [...p.actors, ...p.useCases].find((x) => x.name === name)!.id)!
    expect(vt('客').y).toBeLessThan(vt('注文する').y)
    expect(vt('決済').y).toBeGreaterThan(vt('注文する').y)
    expect(vt('支払う').y).toBeGreaterThan(vt('注文する').y)
    expect(vt('決済').y).toBeGreaterThan(vt('履歴を見る').y)
    expect(v.boundaries[0].y).toBeGreaterThan(vt('客').y)
  })
})

describe('deployment diagrams', () => {
  const build = () => {
    const p = runTool(newProject('x'), 'create_diagram', { type: 'deployment', name: '配置' }).project
    return runTool(p, 'deployment_apply', {
      diagram: '配置',
      nodes: [
        { name: 'ブラウザ', kind: 'device', artifacts: ['WebUML(SPA)'] },
        { name: 'サーバー', kind: 'node', attributes: ['OS: Ubuntu'] },
        { name: 'Node.js', kind: 'environment', parent: 'サーバー', artifacts: ['server.js'] },
        { name: 'Postgres', kind: 'database' },
      ],
      links: [
        { from: 'ブラウザ', to: 'Node.js', label: 'HTTPS' },
        { from: 'Node.js', to: 'Postgres', label: 'SQL' },
      ],
    })
  }
  it('is written by name, with the container drawn around its contents and laid out', () => {
    const r = build()
    expect(r.isError).toBeUndefined()
    expect(JSON.parse(r.output).laid_out).toBe(true)
    const d = r.project.diagrams.find((x) => x.type === 'deployment') as DeploymentDiagram
    const by = (n: string) => d.nodes.find((x) => x.name === n)!
    const server = by('サーバー')
    const env = by('Node.js')
    expect(server.w).toBeGreaterThan(0)
    expect(env.x).toBeGreaterThanOrEqual(server.x)
    expect(env.y).toBeGreaterThanOrEqual(server.y)
    expect(env.x + 100).toBeLessThanOrEqual(server.x + server.w)
    expect(by('ブラウザ').x).toBeLessThan(server.x)
    expect(by('Postgres').x).toBeGreaterThan(server.x + server.w - 1)
    expect(d.links).toHaveLength(2)
    // the diagram as PlantUML nests Node.js in サーバー
    const puml = modelOf('deployment')!.exports[0].generate(r.project, d, 'both')
    expect(puml).toMatch(/node "サーバー"[^\n]*\{[\s\S]*"Node\.js"[\s\S]*\}/)
  })
  it('tidies a diagram again from where the nodes lie, and refuses a bad parent', () => {
    const r = build()
    const d = r.project.diagrams.find((x) => x.type === 'deployment') as DeploymentDiagram
    const again = tidyDeployment(d)
    expect(again.nodes.find((x) => x.name === 'Node.js')!.x).toBe(d.nodes.find((x) => x.name === 'Node.js')!.x)
    expect(runTool(r.project, 'deployment_apply', { diagram: '配置', nodes: [{ name: 'サーバー', parent: 'Node.js' }] }).isError).toBe(true)
    expect(runTool(r.project, 'deployment_apply', { diagram: '配置', links: [{ from: 'ブラウザ', to: '無い' }] }).isError).toBe(true)
  })
})

describe('tidying an activity diagram', () => {
  const build = (lanes: string[]) => {
    let p = runTool(newProject('x'), 'create_diagram', { type: 'activity', name: 'A' }).project
    p = runTool(p, 'activity_apply', {
      diagram: 'A',
      ...(lanes.length ? { lanes } : {}),
      nodes: [
        { key: 's', kind: 'start', ...(lanes.length ? { lane: lanes[0] } : {}) },
        { key: 'a', kind: 'action', label: '受付', ...(lanes.length ? { lane: lanes[0] } : {}) },
        { key: 'd', kind: 'decision', label: '在庫あり?', ...(lanes.length ? { lane: lanes[lanes.length - 1] } : {}) },
        { key: 'b', kind: 'action', label: '出荷', ...(lanes.length ? { lane: lanes[lanes.length - 1] } : {}) },
        { key: 'e', kind: 'end', ...(lanes.length ? { lane: lanes[0] } : {}) },
      ],
      flows: [
        { from: 's', to: 'a' },
        { from: 'a', to: 'd' },
        { from: 'd', to: 'b', guard: 'はい' },
        { from: 'd', to: 'a', guard: 'いいえ' },
        { from: 'b', to: 'e' },
      ],
    }).project
    return p
  }
  const scramble = (p: ReturnType<typeof build>) => ({
    ...p,
    diagrams: p.diagrams.map((d) => (d.type === 'activity' ? { ...d, nodes: d.nodes.map((n: any, i: number) => ({ ...n, x: 5 * i, y: 3 * i })) } : d)),
  })

  it('puts a scrambled flow back in rows down the flows', () => {
    const p = scramble(build([]))
    const r = runTool(p, 'tidy_diagram', { diagram: 'A' })
    expect(r.isError).toBeUndefined()
    const d = r.project.diagrams.find((x) => x.name === 'A') as any
    const y = (k: string) => d.nodes.find((n: any) => n.kind === k || n.label === k).y
    expect(y('start')).toBeLessThan(y('受付'))
    expect(y('受付')).toBeLessThan(y('在庫あり?'))
    expect(y('在庫あり?')).toBeLessThan(y('出荷'))
    expect(y('出荷')).toBeLessThan(y('end'))
  })

  it('keeps each node in its lane and stretches the lanes', () => {
    const p = scramble(build(['受付係', '倉庫']))
    // put every node by hand into the lane it belongs to: those of 受付係 on the left, those of 倉庫 on the right
    const lanes = (p.diagrams.find((d) => d.type === 'activity') as any).lanes
    const inLane = (k: string) => (k === '在庫あり?' || k === '出荷' ? 1 : 0)
    const placed = {
      ...p,
      diagrams: p.diagrams.map((d) => (d.type === 'activity' ? { ...d, nodes: d.nodes.map((n: any) => ({ ...n, x: lanes[inLane(n.label || n.kind)].x + 60, y: 400 - n.y })) } : d)),
    }
    const r = runTool(placed, 'tidy_diagram', { diagram: 'A' })
    const d = r.project.diagrams.find((x) => x.name === 'A') as any
    const lane = (id: string) => d.lanes.find((l: any) => l.id === id)
    for (const n of d.nodes) {
      const l = d.lanes[inLane(n.label || n.kind)]
      expect(n.x).toBeGreaterThanOrEqual(l.x)
      expect(n.x).toBeLessThanOrEqual(l.x + l.w)
      expect(n.y).toBeGreaterThanOrEqual(l.y)
      expect(n.y).toBeLessThanOrEqual(l.y + l.h)
    }
    expect(lane(d.lanes[0].id).x).toBeLessThan(lane(d.lanes[1].id).x)
  })

  it('an empty diagram is left alone', () => {
    const p = runTool(newProject('x'), 'create_diagram', { type: 'activity', name: 'A' }).project
    expect(runTool(p, 'tidy_diagram', { diagram: 'A' }).isError).toBeUndefined()
  })
  it('lays the boxes the way the panel says: direction and spacing', () => {
    const boxes = [
      { id: 'a', w: 100, h: 40 },
      { id: 'b', w: 100, h: 40 },
    ]
    const links = [{ from: 'a', to: 'b' }]
    const lr = layered(boxes, links, { dir: 'LR', nodesep: 30, ranksep: 100 })
    expect(lr.get('b')!.x).toBeGreaterThan(lr.get('a')!.x)
    const tb = layered(boxes, links, { dir: 'TB', nodesep: 30, ranksep: 100 })
    expect(tb.get('b')!.y).toBeGreaterThan(tb.get('a')!.y)
    const rl = layered(boxes, links, { dir: 'RL', nodesep: 30, ranksep: 100 })
    expect(rl.get('b')!.x).toBeLessThan(rl.get('a')!.x)
    const bt = layered(boxes, links, { dir: 'BT', nodesep: 30, ranksep: 100 })
    expect(bt.get('b')!.y).toBeLessThan(bt.get('a')!.y)
    const wide = layered(boxes, links, { dir: 'LR', nodesep: 30, ranksep: 200 })
    expect(wide.get('b')!.x - wide.get('a')!.x).toBeGreaterThan(lr.get('b')!.x - lr.get('a')!.x)
  })
  it('class and state diagrams are laid out too: a parent class above its children, packages and composite states around their contents', () => {
    const p = newProject('P')
    const base = newClassBox(1, 'class', 0, 0)
    const kid = { ...newClassBox(2, 'class', 500, 0), name: 'Kid' }
    const pkg = { id: 'pk', detail: '', name: 'domain', x: -20, y: -20, w: 900, h: 300 }
    const cd = { ...newClassDiagram('C'), classes: [kid, base], packages: [pkg], relations: [newRelation(kid.id, base.id, 'inheritance')] }
    const out = tidyClass(cd)
    const at = (id: string) => out.classes.find((c) => c.id === id)!
    expect(at(kid.id).y).toBeGreaterThan(at(base.id).y)
    const frame = out.packages[0]
    for (const c of out.classes) expect(c.x).toBeGreaterThan(frame.x)
    const lr = tidyClass(cd, { dir: 'LR' })
    expect(lr.classes.find((c) => c.id === kid.id)!.x).toBeGreaterThan(lr.classes.find((c) => c.id === base.id)!.x)
    void p
    const s0 = newStateNode(0, 'initial', 300, 300)
    const a = newStateNode(1, 'state', 0, 0)
    const b = newStateNode(2, 'state', 0, 0)
    const sd = { ...newStateDiagram('S'), states: [s0, a, b], transitions: [newTransition(s0.id, a.id), newTransition(a.id, b.id), newTransition(b.id, b.id)] }
    const so = tidyState(sd)
    const y = (id: string) => so.states.find((s) => s.id === id)!.y
    expect(y(a.id)).toBeGreaterThan(y(s0.id))
    expect(y(b.id)).toBeGreaterThan(y(a.id))
  })
  it('every kind but the ones along time (sequence, timing, the branch history) can be put in order, from one list', () => {
    const missing = KIND_LIST.map((k) => k.type).filter((t) => !TIDIERS[t])
    expect(missing.sort()).toEqual(['gitgraph', 'sequence', 'tasklist', 'timing'])
    for (const k of KIND_LIST) if (TIDIERS[k.type]) expect(k.HeaderTools).toBeDefined()
  })
})
