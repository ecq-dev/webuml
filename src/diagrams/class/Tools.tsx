import { useEffect, useState } from 'react'
import type { ToolsProps } from '../../board/GraphBoard'
import { ToolIcon } from '../../Tools'
import { tr } from '../../i18n'
import type { ClassBox, ClassDiagram } from '../../types'
import type { HeaderToolsProps } from '../types'
import { layoutClasses } from './layout'
import { TidyButton } from '../TidyButton'

// Settings of the whole diagram: how much of each class is shown, and putting the classes in order by their hierarchy.
export function ClassHeader({ apiRef }: HeaderToolsProps) {
  return (
    <>
      <TidyButton apiRef={apiRef} />
      <button className="tab-add icon kind-tool" onClick={() => apiRef.current?.openTool?.()} aria-label={tr('表示と整列')} title={tr('表示と整列(属性・操作の表示、継承の自動整列)')}>
      <ToolIcon path="M4 4h16v16H4z M4 9.5h16 M4 15h16 M9 12v3" />
      </button>
    </>
  )
}

export function ClassTools({ apiRef, diagram, edit, nodes }: ToolsProps<ClassDiagram, ClassBox>) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    apiRef.current = { openTool: () => setOpen((v) => !v) }
    return () => {
      apiRef.current = null
    }
  }, [apiRef])
  if (!open) return null
  const modes: { key: ClassDiagram['show']; label: string }[] = [
    { key: 'all', label: tr('属性と操作') },
    { key: 'attrs', label: tr('属性まで') },
    { key: 'name', label: tr('名前だけ') },
  ]
  return (
    <div className="col-bubble centered picker" role="dialog" aria-label={tr('表示と整列')} onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      <div className="col-bubble-head">
        <b>{tr('表示と整列')}</b>
        <span className="sp" />
        <button className="btn icon" onClick={() => setOpen(false)} aria-label={tr('閉じる')}>
          ×
        </button>
      </div>
      <div className="f">
        {tr('クラスに表示するもの(図全体)')}
        <div className="seg" role="group">
          {modes.map((m) => (
            <button key={m.key} className={`btn${diagram.show === m.key ? ' on' : ''}`} aria-pressed={diagram.show === m.key} onClick={() => edit((d) => ({ ...d, show: m.key }))}>
              {m.label}
            </button>
          ))}
        </div>
      </div>
      <button className="btn" disabled={!nodes.length} onClick={() => (edit((d) => layoutClasses(d)), setOpen(false))}>
        {tr('継承の関係で自動整列')}
      </button>
      <small className="dim">{tr('親を上に、子を下に並べます(実現・集約・コンポジションも上下の関係として扱います)。パッケージの枠は、中のクラスに合わせて大きさが変わります。')}</small>
    </div>
  )
}
