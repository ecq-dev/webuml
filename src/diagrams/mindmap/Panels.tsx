import { Bubble, Header, DetailField } from '../../ui'
import { tr } from '../../i18n'
import type { Branch, Topic } from '../../types'
import type { EdgePanelProps, NodePanelProps } from '../../board/GraphBoard'
import { joinWhen, splitWhen, withDone, withProgress } from './model'

// A date, and a time that may be left empty (the whole day).
function When({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const { date, time } = splitWhen(value)
  return (
    <div className="f">
      {label}
      <div className="row">
        <input type="date" value={date} aria-label={label} onChange={(e) => onChange(joinWhen(e.target.value, time))} />
        <input type="time" value={time} disabled={!date} aria-label={`${label} ${tr('時刻')}`} onChange={(e) => onChange(joinWhen(date, e.target.value))} />
        <button className="btn" disabled={!date} onClick={() => onChange('')}>
          {tr('消す')}
        </button>
      </div>
    </div>
  )
}

export function TopicPanel({ node, set, onDelete, onClose }: NodePanelProps<Topic>) {
  return (
    <Bubble onClose={onClose}>
      <Header title={tr('トピック')} onClose={onClose} />
      <div className="panel-body">
        <label className="f">
          {tr('内容')}
          <input type="text" value={node.text} autoFocus placeholder={tr('例: 企画')} onChange={(e) => set({ text: e.target.value }, 'text')} />
        </label>
        <fieldset className="mm-detail">
          <legend>{tr('詳細')}</legend>
          <When label={tr('予定開始')} value={node.start} onChange={(start) => set({ start }, 'start')} />
          <When label={tr('予定完了')} value={node.end} onChange={(end) => set({ end }, 'end')} />
          <label className="f">
            {tr('完成度')}: {node.progress}%
            <input type="range" min={0} max={100} step={5} value={node.progress} aria-label={tr('完成度')} onChange={(e) => set(withProgress(node, +e.target.value), 'progress')} />
          </label>
          <label className="chk">
            <input type="checkbox" checked={node.done} onChange={(e) => set(withDone(node, e.target.checked))} />
            {tr('完了')}
          </label>
          <label className="f">
            {tr('メモ')}
            <textarea rows={3} value={node.memo} onChange={(e) => set({ memo: e.target.value }, 'memo')} />
          </label>
          <div className="dim">
            {tr(
              '今日が予定開始のトピックは薄い緑、予定完了を過ぎて未完了のものは薄いオレンジで表示します。完了したものは灰色になり、だんだん薄くなって、1週間たつと図から消えます(検索ツールで探せます)',
            )}
          </div>
        </fieldset>
        <div className="dim">{tr('選んだトピックの横のアイコンで、子トピックを追加できます。トピックのつまみから別のトピックへドラッグしてもつなげます。すでに親のあるトピックへつなぐと、関連線(点線)になります')}</div>
        <button className="btn danger" onClick={onDelete}>
          {tr('削除')}
        </button>
      </div>
    </Bubble>
  )
}

export function BranchPanel({ edge, from, to, set, onDelete, onClose }: EdgePanelProps<Branch>) {
  return (
    <Bubble onClose={onClose}>
      <Header title={edge.rel ? tr('関連線') : tr('枝')} onClose={onClose} />
      <div className="panel-body">
        <div>
          <b>{from}</b> → <b>{to}</b>
        </div>
        {edge.rel && <div className="dim">{tr('関連線は親子の枝とは別の線で、どのトピック同士もつなげます')}</div>}
        <DetailField value={edge.detail ?? ''} onChange={(v) => set({ detail: v }, 'detail')} />
        <button className="btn danger" onClick={onDelete}>
          {tr('削除')}
        </button>
      </div>
    </Bubble>
  )
}
