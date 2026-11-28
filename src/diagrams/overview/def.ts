import { tr } from '../../i18n'
import { linkTarget } from '../links'
import type { BoxNode, Project } from '../../types'
import { boxModel, type BoxConfig } from '../box/kit'

// A sequence diagram's first messages, shown inside a frame that points to it.
const preview = (p: Pick<Project, 'diagrams'>, n: BoxNode) => {
  const d = n.link && linkTarget(p, n.link)
  if (!d || d.type !== 'sequence') return []
  const name = (id: string) => d.participants.find((x) => x.id === id)?.name ?? ''
  const lines = d.messages.slice(0, 5).map((m) => `${name(m.from)} → ${name(m.to)}: ${m.label}`)
  return d.messages.length > 5 ? [...lines, '…'] : lines
}

export const overviewConfig: BoxConfig = {
  type: 'overview',
  group: 'interaction',
  label: tr('相互作用概要図'),
  description: tr('シーケンス図を、分岐のある流れの中に並べる'),
  icon: 'M12 3v3 M6 6h12v5H6z M12 11v2 M12 13l4 3-4 3-4-3z',
  size: { width: 190, height: 70 },
  nodeWord: tr('要素'),
  linkWord: tr('流れ'),
  preview,
  hint: tr('空いている所をダブルクリックすると、開始や相互作用の枠を追加するアイコンが出ます'),
  next: (n) => (n.kind === 'start' ? 'ref' : n.kind === 'end' ? 'end' : 'ref'),
  kinds: [
    { key: 'ref', label: tr('相互作用'), icon: 'M4 5h16v14H4z M4 10h6l-2 2H4', shape: 'frame', tag: 'ref', placeholder: tr('例: 認証'), linkTo: { types: ['sequence'], label: tr('参照するシーケンス図') }, puml: 'rectangle' },
    { key: 'decision', label: tr('判断'), icon: 'M12 4l8 8-8 8-8-8z', shape: 'diamond', placeholder: tr('例: 在庫あり?'), puml: 'hexagon' },
    { key: 'start', label: tr('開始'), icon: 'M12 7a5 5 0 100 10 5 5 0 000-10z', shape: 'circle', nameless: true, puml: 'circle' },
    { key: 'end', label: tr('終了'), icon: 'M12 4a8 8 0 100 16 8 8 0 000-16z M12 8a4 4 0 100 8 4 4 0 000-8z', shape: 'final', nameless: true, puml: 'circle' },
    { key: 'bar', label: tr('並行'), icon: 'M3 11h18v2H3z', shape: 'bar', nameless: true, puml: 'rectangle' },
  ],
  links: [{ key: 'flow', label: tr('流れ'), head: 'open' }],
}

export const overviewModel = boxModel(overviewConfig)
