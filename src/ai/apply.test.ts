import { describe, expect, it } from 'vitest'
import { modelOf } from '../diagrams/models'
import { newProject } from '../project'
import type { BoxDiagram, ComponentDiagram, MindmapDiagram, TimingDiagram } from '../types'
import { BOX_CONFIGS } from './box'
import { runTool, TOOLS } from './tools'

const make = (type: string, name = 'D') => runTool(newProject('x'), 'create_diagram', { type, name }).project

describe('the other diagrams are written from the AI', () => {
  it('create_diagram makes every kind that the tools can fill', () => {
    for (const c of BOX_CONFIGS) {
      const p = make(c.type)
      expect(p.diagrams.some((d) => d.type === c.type)).toBe(true)
    }
    for (const t of ['component', 'timing', 'deployment']) expect(make(t).diagrams.some((d) => d.type === t)).toBe(true)
    expect(make('mindmap').diagrams.some((d) => d.type === 'mindmap')).toBe(true)
    expect(runTool(newProject('x'), 'create_diagram', { type: 'nope', name: 'x' }).isError).toBe(true)
  })

  it('box_apply: a package diagram, with a package holding packages, laid out', () => {
    const p = make('package')
    const r = runTool(p, 'box_apply', {
      diagram: 'D',
      nodes: [
        { name: '注文', kind: 'package' },
        { name: '画面', kind: 'package', parent: '注文' },
        { name: 'ドメイン', kind: 'package', parent: '注文' },
        { name: '共通', kind: 'package' },
      ],
      links: [{ from: '画面', to: 'ドメイン', type: 'import' }, { from: '注文', to: '共通', type: 'dependency' }],
    })
    expect(r.isError).toBeUndefined()
    expect(JSON.parse(r.output).laid_out).toBe(true)
    const d = r.project.diagrams.find((x) => x.name === 'D') as BoxDiagram
    const by = (n: string) => d.nodes.find((x) => x.name === n)!
    expect(by('注文').w).toBeGreaterThan(0)
    for (const c of ['画面', 'ドメイン']) {
      expect(by(c).x).toBeGreaterThanOrEqual(by('注文').x)
      expect(by(c).x + 100).toBeLessThanOrEqual(by('注文').x + by('注文').w)
    }
    expect(d.links.map((l) => l.type)).toEqual(['import', 'dependency'])
    const puml = modelOf('package')!.exports[0].generate(r.project, d, 'both')
    expect(puml).toMatch(/package "注文"[^\n]*\{[\s\S]*"画面"[\s\S]*"ドメイン"[\s\S]*\}/)
  })

  it('box_apply: a flowchart takes the JIS symbols for preparation, loops and connectors', () => {
    const p = make('flowchart')
    const r = runTool(p, 'box_apply', {
      diagram: 'D',
      nodes: [{ name: '初期化', kind: 'preparation' }, { name: '全件', kind: 'loopStart' }, { name: '終わり', kind: 'loopEnd' }, { name: 'A', kind: 'connector' }],
      links: [{ from: '初期化', to: '全件' }, { from: '全件', to: '終わり' }, { from: '終わり', to: 'A' }],
    })
    const d = r.project.diagrams.find((x) => x.name === 'D') as BoxDiagram
    expect(d.nodes.map((n) => n.kind).sort()).toEqual(['connector', 'loopEnd', 'loopStart', 'preparation'])
  })

  it('gitgraph_apply: branches, commits in order, tags, and merge lines; written again it keeps ids', () => {
    const input = {
      diagram: 'D',
      branches: ['main', 'feature/login'],
      commits: [
        { name: '初期化', branch: 'main', tag: 'v0.1' },
        { name: 'ログイン追加', branch: 'feature/login' },
        { name: 'ログイン完成', branch: 'feature/login' },
        { name: 'マージ', branch: 'main' },
      ],
      links: [
        { from: '初期化', to: 'ログイン追加', type: 'branch' },
        { from: 'ログイン完成', to: 'マージ', type: 'merge', label: '--no-ff' },
      ],
    }
    const a = runTool(make('gitgraph'), 'gitgraph_apply', input)
    expect(a.isError).toBeUndefined()
    const d = a.project.diagrams.at(-1) as any
    expect(d.nodes.filter((n: any) => n.kind === 'lane')).toHaveLength(2)
    const xs = ['初期化', 'ログイン追加', 'ログイン完成', 'マージ'].map((n) => d.nodes.find((x: any) => x.name === n).x)
    expect(xs).toEqual([...xs].sort((p, q) => p - q))
    const lane = d.nodes.find((n: any) => n.name === 'feature/login')
    const c1 = d.nodes.find((n: any) => n.name === 'ログイン追加')
    expect(c1.y).toBeGreaterThan(lane.y)
    expect(c1.y).toBeLessThan(lane.y + lane.h)
    // joined on a branch (1), tag (1), branch point (1), merge (1) and the line between the two commits of the feature branch (1)
    expect(d.links.map((l: any) => l.type).sort()).toEqual(['branch', 'merge', 'merge', 'merge', 'tagged'])
    const id = c1.id
    const b = runTool(a.project, 'gitgraph_apply', input)
    expect((b.project.diagrams.at(-1) as any).nodes.find((n: any) => n.name === 'ログイン追加').id).toBe(id)
    expect(runTool(a.project, 'gitgraph_apply', { diagram: 'D', branches: ['main'], commits: [{ name: 'x', branch: 'dev' }] }).isError).toBe(true)
    expect(runTool(a.project, 'gitgraph_apply', { diagram: 'D', branches: ['main'], commits: [{ name: 'x', branch: 'main' }, { name: 'X', branch: 'main' }] }).isError).toBe(true)
  })
  it('timing_apply: markers are added, found again by label, and stretch the axis', () => {
    const p = make('timing')
    const a = runTool(p, 'timing_apply', { diagram: 'D', lines: [{ name: 'A' }], markers: [{ at: 14, label: '締切' }] })
    const b = runTool(a.project, 'timing_apply', { diagram: 'D', markers: [{ at: 16, label: '締切', dashed: true }] })
    const d = b.project.diagrams.find((x) => x.name === 'D') as TimingDiagram
    expect(d.markers).toHaveLength(1)
    expect(d.markers![0]).toMatchObject({ at: 16, label: '締切', dashed: true })
    expect(d.ticks).toBeGreaterThan(16)
  })

  it('timing_apply: a message may arrive later than it is sent (slanted)', () => {
    const p = make('timing')
    const r = runTool(p, 'timing_apply', { diagram: 'D', lines: [{ name: 'A' }, { name: 'B' }], messages: [{ from: 'A', to: 'B', at: 2, until: 5, label: 'req' }] })
    const d = r.project.diagrams.find((x) => x.name === 'D') as TimingDiagram
    expect(d.messages[0]).toMatchObject({ at: 2, until: 5 })
    expect(d.ticks).toBeGreaterThanOrEqual(7)
  })

  it('box_apply: a flowchart reads top to bottom, and wrong kinds are refused', () => {
    const p = make('flowchart')
    const r = runTool(p, 'box_apply', {
      diagram: 'D',
      nodes: [{ name: '開始', kind: 'terminal' }, { name: '在庫あり?', kind: 'decision' }, { name: '出荷する', kind: 'process' }, { name: '欠品を連絡', kind: 'process' }],
      links: [{ from: '開始', to: '在庫あり?' }, { from: '在庫あり?', to: '出荷する', label: 'はい' }, { from: '在庫あり?', to: '欠品を連絡', label: 'いいえ' }],
    })
    const d = r.project.diagrams.find((x) => x.name === 'D') as BoxDiagram
    const by = (n: string) => d.nodes.find((x) => x.name === n)!
    expect(by('開始').y).toBeLessThan(by('在庫あり?').y)
    expect(by('在庫あり?').y).toBeLessThan(by('出荷する').y)
    expect(runTool(p, 'box_apply', { diagram: 'D', nodes: [{ name: 'x', kind: 'nope' }] }).isError).toBe(true)
    expect(runTool(p, 'box_apply', { diagram: 'D', nodes: [{ name: 'a', kind: 'process', parent: 'b' }, { name: 'b', kind: 'process' }] }).isError).toBe(true)
    expect(runTool(make('er'), 'box_apply', { diagram: 'D', nodes: [] }).isError).toBe(true)
  })

  it('component_apply: components, interfaces, provides / requires, nesting', () => {
    const r = runTool(make('component'), 'component_apply', {
      diagram: 'D',
      nodes: [{ name: '注文サービス' }, { name: '在庫サービス' }, { name: 'API', kind: 'component' }, { name: '在庫照会', kind: 'interface' }, { name: '内部', parent: 'API' }],
      links: [{ from: '在庫サービス', to: '在庫照会', type: 'provides' }, { from: '注文サービス', to: '在庫照会', type: 'requires' }],
    })
    expect(r.isError).toBeUndefined()
    const d = r.project.diagrams.find((x) => x.name === 'D') as ComponentDiagram
    expect(d.components.find((c) => c.name === 'API')!.w).toBeGreaterThan(0)
    expect(d.links.map((l) => l.type)).toEqual(['provides', 'requires'])
    expect(runTool(r.project, 'component_apply', { diagram: 'D', nodes: [{ name: 'x', parent: '在庫照会' }] }).isError).toBe(true)
  })

  it('timing_apply: lines with states and changes, messages, the axis grows', () => {
    const r = runTool(make('timing'), 'timing_apply', {
      diagram: 'D',
      unit: 'ms',
      lines: [{ name: 'クライアント', states: ['待機', '送信中', '完了'], changes: [{ at: 2, state: '送信中' }, { at: 8, state: '完了' }] }, { name: 'サーバー', states: ['待機', '処理中'], changes: [{ at: 4, state: '処理中' }, { at: 12, state: '待機' }] }],
      messages: [{ from: 'クライアント', to: 'サーバー', at: 3, label: '要求' }],
    })
    expect(r.isError).toBeUndefined()
    const d = r.project.diagrams.find((x) => x.name === 'D') as TimingDiagram
    expect(d.lines).toHaveLength(2)
    expect(d.ticks).toBeGreaterThanOrEqual(14)
    expect(d.lines[1].y).toBeGreaterThan(d.lines[0].y)
    expect(d.unit).toBe('ms')
    expect(runTool(r.project, 'timing_apply', { diagram: 'D', lines: [{ name: 'サーバー', changes: [{ at: 1, state: '無い状態' }] }] }).isError).toBe(true)
  })

  it('tidy_diagram puts the box kinds in order, and the tools are all listed', () => {
    const r = runTool(make('package'), 'box_apply', { diagram: 'D', nodes: [{ name: 'a', kind: 'package' }, { name: 'b', kind: 'package' }], links: [{ from: 'a', to: 'b' }] })
    expect(runTool(r.project, 'tidy_diagram', { diagram: 'D' }).isError).toBeUndefined()
    expect(runTool(make('class'), 'tidy_diagram', { diagram: 'D' }).isError).toBeUndefined()
    expect(runTool(make('timing'), 'tidy_diagram', { diagram: 'D' }).isError).toBe(true)
    expect(TOOLS.map((t) => t.name)).toEqual(expect.arrayContaining(['box_apply', 'component_apply', 'timing_apply', 'deployment_apply']))
  })

  it('mindmap_apply: a tree, branches to both sides, kept ids, relations', () => {
    const p = make('mindmap')
    const tree = {
      diagram: 'D',
      root: { text: '新サービス', children: [{ text: '企画', memo: 'ねらい', progress: 50, children: [{ text: '市場調査' }, { text: '競合' }] }, { text: '開発', children: [{ text: '設計' }, { text: '製造' }] }, { text: '運用' }, { text: '集客' }] },
      relations: [{ from: '設計', to: '市場調査' }],
    }
    const r = runTool(p, 'mindmap_apply', tree)
    expect(r.isError).toBeUndefined()
    const d = r.project.diagrams.find((x) => x.name === 'D') as MindmapDiagram
    const by = (t: string) => d.topics.find((x) => x.text === t)!
    expect(d.topics).toHaveLength(9)
    expect(d.branches.filter((b) => !b.rel)).toHaveLength(8)
    expect(d.branches.filter((b) => b.rel)).toHaveLength(1)
    expect(by('企画').x).toBeGreaterThan(by('新サービス').x)
    expect(by('運用').x).toBeLessThan(by('新サービス').x)
    expect(by('市場調査').x).toBeGreaterThan(by('企画').x)
    expect(by('企画').progress).toBe(50)
    // written again: the same topics keep their ids and what was set; the memo given again changes
    const again = runTool(r.project, 'mindmap_apply', { ...tree, root: { ...tree.root, children: tree.root.children.map((c) => (c.text === '企画' ? { text: '企画', progress: 80, children: c.children } : c)) } })
    const d2 = again.project.diagrams.find((x) => x.name === 'D') as MindmapDiagram
    expect(d2.topics.find((x) => x.text === '企画')!.id).toBe(by('企画').id)
    expect(d2.topics.find((x) => x.text === '企画')!.memo).toBe('ねらい')
    expect(d2.topics.find((x) => x.text === '企画')!.progress).toBe(80)
    expect(runTool(p, 'mindmap_apply', { diagram: 'D', root: { text: 'a', children: [{ text: '' }] } }).isError).toBe(true)
    expect(runTool(p, 'mindmap_apply', { diagram: 'D', root: { text: 'a', start: '来週' } }).isError).toBe(true)
    expect(runTool(p, 'mindmap_apply', { diagram: 'D', root: { text: 'a' }, relations: [{ from: 'a', to: 'zz' }] }).isError).toBe(true)
  })
})
