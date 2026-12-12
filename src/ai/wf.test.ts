import { expect, it } from 'vitest'
import { newProject } from '../project'
import { runTool } from './tools'
it('wireframe and screen flow from the AI', () => {
  let p = runTool(newProject('x'), 'create_diagram', { type: 'wireframe', name: 'L' }).project
  p = runTool(p, 'create_diagram', { type: 'screenflow', name: 'F' }).project
  p = runTool(p, 'box_apply', { diagram: 'L', nodes: [
    { name: 'ログイン画面', kind: 'screen' }, { name: 'ヘッダー', kind: 'header', parent: 'ログイン画面' },
    { name: 'メール', kind: 'input', parent: 'ログイン画面' }, { name: '送信', kind: 'button', parent: 'ログイン画面' } ] }).project
  const L = p.diagrams.find((d) => d.name === 'L') as any
  const by = (n: string) => L.nodes.find((x: any) => x.name === n)
  expect(by('ヘッダー').y).toBeLessThan(by('メール').y)
  expect(by('メール').y).toBeLessThan(by('送信').y)
  expect(by('メール').x).toBe(by('送信').x)
  expect(by('ログイン画面').h).toBeGreaterThan(by('送信').y - by('ログイン画面').y)
  const r = runTool(p, 'box_apply', { diagram: 'F', nodes: [{ name: 'ログイン画面', kind: 'screen', layout: 'L' }, { name: 'ホーム', kind: 'screen' }], links: [{ from: 'ログイン画面', to: 'ホーム' }] })
  const F = r.project.diagrams.find((d) => d.name === 'F') as any
  expect(F.nodes.find((n: any) => n.name === 'ログイン画面').link.diagram).toBe(L.id)
})
