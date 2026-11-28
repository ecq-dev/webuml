import { DiagramLinkField } from '../../board/DiagramLinkField'
import type { EdgePanelProps, NodePanelProps } from '../../board/GraphBoard'
import { tr } from '../../i18n'
import type { BoxLink, BoxNode } from '../../types'
import { Bubble, DetailField, Header } from '../../ui'
import { elementsOf, linkTarget } from '../links'
import { kindDef, linkDef, type BoxConfig } from './kit'

export const boxNodePanel =
  (c: BoxConfig) =>
  ({ node, set, onDelete, onClose, project, diagram, openDiagram }: NodePanelProps<BoxNode>) => {
    const k = kindDef(c, node.kind)
    const target = node.link && linkTarget(project, node.link)
    // Kinds of the same look can be swapped; marks stay what they are.
    const swaps = c.kinds.filter((x) => !x.nameless && !k.nameless)
    return (
      <Bubble onClose={onClose}>
        <Header title={k.label} onClose={onClose} />
        <div className="panel-body">
          {!k.nameless && (
            <label className="f">
              {tr('名前')}
              <input type="text" value={node.name} autoFocus placeholder={k.placeholder} onChange={(e) => set({ name: e.target.value }, 'name')} />
            </label>
          )}
          {swaps.length > 4 && (
            <label className="f">
              {tr('種類')}
              <select value={node.kind} onChange={(e) => set({ kind: e.target.value })}>
                {swaps.map((x) => (
                  <option key={x.key} value={x.key}>
                    {x.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {swaps.length > 1 && swaps.length <= 4 && (
            <div className="seg" role="group" aria-label={tr('種類')}>
              {swaps.map((x) => (
                <button key={x.key} className={`btn${node.kind === x.key ? ' on' : ''}`} aria-pressed={node.kind === x.key} onClick={() => set({ kind: x.key })}>
                  {x.label}
                </button>
              ))}
            </div>
          )}
          {k.linkTo && (
            <>
              <DiagramLinkField
                project={project}
                label={k.linkTo.label}
                types={k.linkTo.types}
                except={diagram.id}
                value={node.link?.diagram}
                onOpen={openDiagram}
                onChange={(id) => set({ link: id ? { diagram: id } : undefined })}
              />
              {k.linkTo.element && target && (
                <label className="f">
                  {k.linkTo.elementLabel}
                  <select value={node.link?.element ?? ''} onChange={(e) => set({ link: { diagram: target.id, ...(e.target.value ? { element: e.target.value } : {}) } })}>
                    <option value="">{tr('指定しない')}</option>
                    {elementsOf(target).map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          )}
          {k.editStereotype && (
            <label className="f">
              {k.stereotypeLabel ?? tr('ステレオタイプ(任意)')}
              <input type="text" value={node.stereotype} onChange={(e) => set({ stereotype: e.target.value }, 'stereotype')} />
            </label>
          )}
          {k.body && (
            <label className="f">
              {k.body.label}
              <textarea rows={4} value={node.body} placeholder={k.body.placeholder} onChange={(e) => set({ body: e.target.value }, 'body')} />
            </label>
          )}
          {k.holds && <div className="dim">{tr('選ぶと右下に出るつまみで広げると、中に別の部品を置けます。中に置いたものは一緒に動きます')}</div>}
          {node.w > 0 && (
            <button className="btn" onClick={() => set({ w: 0, h: 0 })}>
              {tr('大きさを自動に戻す')}
            </button>
          )}
          <DetailField value={node.detail ?? ''} onChange={(v) => set({ detail: v }, 'detail')} />
          <button className="btn danger" onClick={onDelete}>
            {tr('削除')}
          </button>
        </div>
      </Bubble>
    )
  }

export const boxLinkPanel =
  (c: BoxConfig) =>
  ({ edge, from, to, set, onSwap, onDelete, onClose }: EdgePanelProps<BoxLink>) => {
    const def = linkDef(c, edge.type)
    return (
      <Bubble onClose={onClose}>
        <Header title={def.label} onClose={onClose} />
        <div className="panel-body">
          <div>
            <b>{from}</b> → <b>{to}</b>
          </div>
          {c.links.length > 1 && (
            <div className="seg" role="group" aria-label={tr('線の種類')}>
              {c.links.map((l) => (
                <button key={l.key} className={`btn${edge.type === l.key ? ' on' : ''}`} aria-pressed={edge.type === l.key} onClick={() => set({ type: l.key })}>
                  {l.label}
                </button>
              ))}
            </div>
          )}
          {def.hint && <div className="dim">{def.hint}</div>}
          {c.lines ? (
            <label className="f">
              {c.lines.label}
              <textarea rows={4} value={edge.label} autoFocus placeholder={c.lines.placeholder} onChange={(e) => set({ label: e.target.value }, 'label')} />
            </label>
          ) : (
            <label className="f">
              {tr('ラベル(任意)')}
              <input type="text" value={edge.label} autoFocus onChange={(e) => set({ label: e.target.value }, 'label')} />
            </label>
          )}
          {c.ends && (
            <div className="row">
              <label className="f" style={{ flex: 1 }}>
                {tr('{name} 側の多重度', { name: from })}
                <input type="text" value={edge.fromEnd} placeholder="1" onChange={(e) => set({ fromEnd: e.target.value }, 'fromEnd')} />
              </label>
              <label className="f" style={{ flex: 1 }}>
                {tr('{name} 側の多重度', { name: to })}
                <input type="text" value={edge.toEnd} placeholder="0..*" onChange={(e) => set({ toEnd: e.target.value }, 'toEnd')} />
              </label>
            </div>
          )}
          <DetailField value={edge.detail ?? ''} onChange={(v) => set({ detail: v }, 'detail')} />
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
