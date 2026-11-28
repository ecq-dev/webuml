import { useEffect, useMemo, useState } from 'react'
import { tr } from '../../i18n'
import type { MindmapDiagram, Topic } from '../../types'
import type { ToolsProps } from '../../board/GraphBoard'
import { hiddenIds, standing } from './model'

const when = (w: string) => w.replace('T', ' ')
const STANDING_NAME = { done: tr('完了'), late: tr('遅れ'), today: tr('今日開始') }

// The mind map's finder: every topic, finished and out-of-sight ones too, narrowed by a keyword; the one picked shows its details.
export function MindmapTools({ apiRef, diagram, nodes, reveal, edit }: ToolsProps<MindmapDiagram, Topic>) {
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [pickId, setPickId] = useState<string | null>(null)
  const hid = useMemo(() => hiddenIds(diagram.topics, diagram.branches), [diagram.topics, diagram.branches])
  const hits = useMemo(() => {
    const k = q.trim().toLowerCase()
    return nodes.filter((t) => !k || [t.text, t.memo, t.start, t.end].some((s) => s.toLowerCase().includes(k))).sort((a, b) => a.text.localeCompare(b.text))
  }, [nodes, q])
  const pick = nodes.find((t) => t.id === pickId)
  const path = (t: Topic) => {
    const names: string[] = []
    for (let cur: Topic | undefined = t, i = 0; cur && i < 50; i++) {
      names.unshift(cur.text || tr('(無題)'))
      const up = diagram.branches.find((b) => !b.rel && b.to === cur!.id)
      cur = up && nodes.find((x) => x.id === up.from)
    }
    return names.join(' › ')
  }
  // The button is in the header bar (MindmapHeader); it reaches the finder through the board's handle.
  useEffect(() => {
    apiRef.current = { openTool: () => setOpen((v) => !v) }
    return () => {
      apiRef.current = null
    }
  }, [apiRef])
  const reopen = (id: string) => edit((d) => ({ ...d, topics: d.topics.map((t) => (t.id === id ? { ...t, done: false, doneAt: 0 } : t)) }))

  return (
    <>
      {open && (
        <div className="col-bubble centered picker" role="dialog" aria-label={tr('トピックを探す')} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
          <div className="col-bubble-head">
            <b>{tr('トピックを探す')}</b>
            <span className="dim">{tr('{a}/{b}件', { a: hits.length, b: nodes.length })}</span>
            <span className="sp" />
            <button className="btn icon" onClick={() => setOpen(false)} aria-label={tr('閉じる')}>
              ×
            </button>
          </div>
          <input
            type="text"
            autoFocus
            aria-label={tr('キーワード')}
            placeholder={tr('キーワードで絞り込み(内容・メモ・日付。完了済みも含む)')}
            autoComplete="off"
            spellCheck={false}
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <ul className="results inline" role="listbox">
            {hits.length === 0 && <li className="none">{tr('該当するトピックがありません')}</li>}
            {hits.slice(0, 100).map((t) => {
              const st = standing(t)
              return (
                <li key={t.id} role="option" aria-selected={t.id === pickId} className={t.id === pickId ? 'on' : ''} onClick={() => setPickId(t.id)}>
                  <b>{t.text || tr('(無題)')}</b>
                  {st && <span className="placed">{STANDING_NAME[st]}</span>}
                  {hid.has(t.id) && <span className="mm-hidden-tag">{tr('非表示')}</span>}
                  <span className="sp" />
                  {(t.start || t.end) && <span className="dim">{[when(t.start), when(t.end)].join(' 〜 ')}</span>}
                </li>
              )
            })}
          </ul>
          {pick && (
            <div className="mm-find-detail">
              <b>{path(pick)}</b>
              <dl>
                <dt>{tr('予定開始')}</dt>
                <dd>{when(pick.start) || '-'}</dd>
                <dt>{tr('予定完了')}</dt>
                <dd>{when(pick.end) || '-'}</dd>
                <dt>{tr('完成度')}</dt>
                <dd>{pick.progress}%</dd>
                <dt>{tr('完了')}</dt>
                <dd>{pick.done && pick.doneAt ? new Date(pick.doneAt).toLocaleString() : pick.done ? tr('済み') : '-'}</dd>
                <dt>{tr('メモ')}</dt>
                <dd>{pick.memo || '-'}</dd>
              </dl>
              <div className="row">
                {!hid.has(pick.id) && (
                  <button
                    className="btn"
                    onClick={() => {
                      setOpen(false)
                      reveal(pick.id)
                    }}
                  >
                    {tr('図で表示')}
                  </button>
                )}
                {pick.done && (
                  <button className="btn" onClick={() => reopen(pick.id)}>
                    {tr('完了を取り消す')}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  )
}
