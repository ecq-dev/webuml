import { tr } from '../../i18n'
import type { BoxDiagram, SequenceDiagram } from '../../types'
import { boxModel, newBoxLink, newBoxNode, type BoxConfig } from '../box/kit'
import { byX } from '../sequence/model'

export const communicationConfig: BoxConfig = {
  type: 'communication',
  group: 'interaction',
  label: tr('コミュニケーション図'),
  description: tr('参加者のつながりと、番号つきのメッセージ'),
  icon: 'M3 7h7v5H3z M14 14h7v5h-7z M10 10l4 5 M13 8h5 M16 6l2 2-2 2',
  size: { width: 130, height: 44 },
  nodeWord: tr('参加者'),
  linkWord: tr('リンク'),
  selfLoops: true,
  hint: tr('空いている所をダブルクリックすると、参加者を追加するアイコンが出ます'),
  lines: { label: tr('メッセージ(1行に1つ)'), placeholder: tr('例: 1: 注文する()') },
  kinds: [
    { key: 'participant', label: tr('参加者'), icon: 'M4 7h16v10H4z', shape: 'box', placeholder: tr('例: 注文画面'), puml: 'rectangle' },
    { key: 'actor', label: tr('アクター'), icon: 'M12 4a3 3 0 100 6 3 3 0 000-6z M12 10v6 M6 13h12 M12 16l-4 5 M12 16l4 5', shape: 'actor', placeholder: tr('例: 顧客'), puml: 'actor' },
  ],
  links: [{ key: 'link', label: tr('リンク'), head: 'none' }],
}

export const communicationModel = boxModel(communicationConfig)

// The same conversation as a sequence diagram: each participant a box, each pair that talks a line, with the messages in order. An arrow says which way one goes.
export function fromSequence(seq: SequenceDiagram, d: BoxDiagram): BoxDiagram {
  const ps = byX(seq.participants)
  const nodes = ps.map((p, i) => ({ ...newBoxNode(communicationConfig, i + 1, p.kind === 'actor' ? 'actor' : 'participant', (i % 3) * 300 + (Math.floor(i / 3) % 2) * 150, Math.floor(i / 3) * 220), name: p.name }))
  const box = new Map(ps.map((p, i) => [p.id, nodes[i].id]))
  const links = new Map<string, ReturnType<typeof newBoxLink>>()
  seq.messages.forEach((m, i) => {
    const a = box.get(m.from)
    const b = box.get(m.to)
    if (!a || !b) return
    const key = [a, b].sort().join(':')
    const link = links.get(key) ?? newBoxLink(communicationConfig, a, b)
    const line = `${i + 1}: ${link.from === a ? '→' : '←'} ${m.label.trim()}`.trim()
    links.set(key, { ...link, label: link.label ? `${link.label}\n${line}` : line })
  })
  return { ...d, nodes, links: [...links.values()] }
}
