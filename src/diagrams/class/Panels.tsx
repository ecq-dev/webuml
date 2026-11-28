import type { FramePanelProps } from '../../board/GraphBoard'
import { Bubble, Confirm, Header, DetailField } from '../../ui'
import { tr } from '../../i18n'
import type { ClassBox, ClassDiagram, ClassKind, ClassPackage, ClassRelation, ClassRelType, Diagram } from '../../types'
import { KIND_NAME, multProblem } from './model'
import { REL_LABEL } from './export'

type SetClass = (patch: Partial<ClassBox>, key?: string) => void
type SetRel = (patch: Partial<ClassRelation>, key?: string) => void

export const PRIMITIVES = ['string', 'number', 'boolean', 'int', 'long', 'double', 'float', 'void', 'Date', 'String', 'Integer', 'Boolean', 'List', 'Map']
const KINDS: ClassKind[] = ['class', 'abstract', 'interface', 'enum']

export function ClassPanel({ box, set, onDelete, onClose }: { box: ClassBox; set: SetClass; onDelete: () => void; onClose: () => void; diagram: Diagram }) {
  const enumKind = box.kind === 'enum'
  return (
    <Bubble onClose={onClose}>
      <Header title={KIND_NAME(box.kind)} onClose={onClose} />
      <div className="panel-body">
        <label className="f">
          {tr('名前')}
          <input type="text" value={box.name} autoFocus onChange={(e) => set({ name: e.target.value }, 'name')} />
        </label>
        <div className="seg" role="group" aria-label={tr('種類')}>
          {KINDS.map((k) => (
            <button key={k} className={`btn${box.kind === k ? ' on' : ''}`} aria-pressed={box.kind === k} onClick={() => set({ kind: k })}>
              {KIND_NAME(k)}
            </button>
          ))}
        </div>
        <div className="grid-id">
          <label className="f">
            {tr('ステレオタイプ(任意)')}
            <input type="text" value={box.stereotype} placeholder={tr('例: entity')} onChange={(e) => set({ stereotype: e.target.value }, 'stereotype')} />
          </label>
          {!enumKind && (
            <label className="f">
              {tr('型パラメータ(任意)')}
              <input type="text" className="mono" value={box.typeParams} placeholder="T, U" onChange={(e) => set({ typeParams: e.target.value }, 'typeParams')} />
            </label>
          )}
        </div>
        <label className="check">
          <input type="checkbox" checked={box.fold} onChange={(e) => set({ fold: e.target.checked })} />
          <span>{tr('属性と操作をたたむ(名前だけ表示)')}</span>
        </label>
        <DetailField value={box.detail ?? ''} onChange={(v) => set({ detail: v }, 'detail')} />
        <Confirm label={tr('クラスを削除')} onYes={onDelete} />
      </div>
    </Bubble>
  )
}

const TYPES: ClassRelType[] = ['association', 'directed', 'inheritance', 'realization', 'dependency', 'aggregation', 'composition']

export function RelationPanel({
  rel,
  from,
  to,
  set,
  onSwap,
  onDelete,
  onClose,
  diagram,
}: {
  rel: ClassRelation
  from: string
  to: string
  set: SetRel
  onSwap: () => void
  onDelete: () => void
  onClose: () => void
  diagram: Diagram
}) {
  const classes = (diagram as ClassDiagram).classes.filter((c) => c.id !== rel.from && c.id !== rel.to)
  const labels = REL_LABEL()
  const hint: Partial<Record<ClassRelType, string>> = {
    inheritance: tr('{from} は {to} を継承します(矢印は親へ)', { from, to }),
    realization: tr('{from} は インターフェース {to} を実装します', { from, to }),
    aggregation: tr('{from} は {to} を持ちます(部分は単独でも存在できます)', { from, to }),
    composition: tr('{from} は {to} を持ちます(部分は全体と一緒に消えます)', { from, to }),
    dependency: tr('{from} は {to} を利用します', { from, to }),
  }
  return (
    <Bubble onClose={onClose}>
      <Header title={tr('関係')} onClose={onClose} />
      <div className="panel-body">
        <div>
          <b>{from}</b> → <b>{to}</b>
        </div>
        <div className="seg wrap" role="group" aria-label={tr('関係の種類')}>
          {TYPES.map((t) => (
            <button key={t} className={`btn${rel.type === t ? ' on' : ''}`} aria-pressed={rel.type === t} onClick={() => set({ type: t })}>
              {labels[t]}
            </button>
          ))}
        </div>
        {hint[rel.type] && <div className="dim">{hint[rel.type]}</div>}
        <label className="f">
          {tr('ラベル')}
          <input type="text" value={rel.label} placeholder={tr('例: 所属する')} onChange={(e) => set({ label: e.target.value }, 'label')} />
        </label>
        <datalist id="mult-list">
          {['1', '0..1', '*', '0..*', '1..*'].map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
        <div className="grid-id">
          <label className="f">
            {tr('多重度(元側)')}
            <input
              type="text"
              className={`mono${multProblem(rel.fromMult) ? ' bad' : ''}`}
              list="mult-list"
              value={rel.fromMult}
              placeholder="1"
              onChange={(e) => set({ fromMult: e.target.value }, 'fromMult')}
            />
          </label>
          <label className="f">
            {tr('多重度(先側)')}
            <input
              type="text"
              className={`mono${multProblem(rel.toMult) ? ' bad' : ''}`}
              list="mult-list"
              value={rel.toMult}
              placeholder="0..*"
              onChange={(e) => set({ toMult: e.target.value }, 'toMult')}
            />
          </label>
        </div>
        {(multProblem(rel.fromMult) || multProblem(rel.toMult)) && <div className="dim warn">{tr('多重度は 1、*、0..1、1..* のように書きます(下限は上限以下)')}</div>}
        <div className="grid-id">
          <label className="f">
            {tr('役割名(元側)')}
            <input type="text" value={rel.fromRole} placeholder={tr('例: 注文者')} onChange={(e) => set({ fromRole: e.target.value }, 'fromRole')} />
          </label>
          <label className="f">
            {tr('役割名(先側)')}
            <input type="text" value={rel.toRole} placeholder={tr('例: 明細')} onChange={(e) => set({ toRole: e.target.value }, 'toRole')} />
          </label>
        </div>
        <label className="f">
          {tr('関連クラス(この関連の情報を持つクラス)')}
          <select value={rel.via} onChange={(e) => set({ via: e.target.value })}>
            <option value="">{tr('なし')}</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name || tr('(無名)')}
              </option>
            ))}
          </select>
        </label>
        {rel.bend && (
          <button className="btn" onClick={() => set({ bend: null })}>
            {tr('線をまっすぐに戻す')}
          </button>
        )}
        <div className="dim">{tr('選ぶと線の中ほどに丸が出ます。ドラッグで線を曲げられ、ダブルクリックで戻ります')}</div>
        <DetailField value={rel.detail ?? ''} onChange={(v) => set({ detail: v }, 'detail')} />
        <div className="row">
          <button className="btn" onClick={onSwap}>
            {tr('向きを入れ替え')}
          </button>
          <button className="btn danger" onClick={onDelete}>
            {tr('削除')}
          </button>
        </div>
      </div>
    </Bubble>
  )
}

export function PackagePanel({ frame, set, onDelete, onClose }: FramePanelProps<ClassPackage>) {
  return (
    <Bubble onClose={onClose}>
      <Header title={tr('パッケージ')} onClose={onClose} />
      <div className="panel-body">
        <label className="f">
          {tr('名前')}
          <input type="text" value={frame.name} autoFocus placeholder={tr('例: domain.order')} onChange={(e) => set({ name: e.target.value }, 'name')} />
        </label>
        <div className="dim">{tr('枠の上端をドラッグすると、中のクラスごと動きます。選ぶと右下に出るつまみで大きさを変えられます。クラスの中心が枠の中にあれば、そのパッケージのクラスです')}</div>
        <DetailField value={frame.detail ?? ''} onChange={(v) => set({ detail: v }, 'detail')} />
        <button className="btn danger" onClick={onDelete}>
          {tr('削除')}
        </button>
      </div>
    </Bubble>
  )
}
