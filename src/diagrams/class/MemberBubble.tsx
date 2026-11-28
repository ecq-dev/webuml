import { useState } from 'react'
import { tr } from '../../i18n'
import { joinMember, splitMember, VIS, type MemberKind } from './rows'

// The bubble that edits one member of a class, as an ER column's does: its visibility, name and type (or arguments and return type), static / abstract.
// The members before and after it can be walked through, Enter closes it and Ctrl+Enter adds another.
const FIELD = { attributes: /^([^:]*?)\s*(?::\s*(.*))?$/, operations: /^(.*\))\s*(?::\s*(.*))?$/ }

export function MemberBubble({
  text,
  kind,
  enumValue,
  title,
  at,
  total,
  x,
  y,
  bounds,
  types,
  onChange,
  onNavigate,
  onAdd,
  onClose,
}: {
  text: string
  kind: MemberKind
  // An enum's values are plain names.
  enumValue: boolean
  title: string
  at: number
  total: number
  x: number
  y: number
  bounds: { w: number; h: number }
  types: string[]
  onChange: (text: string) => void
  onNavigate: (step: -1 | 1) => void
  onAdd: () => void
  onClose: () => void
}) {
  const m = splitMember(text)
  const found = (FIELD[kind].exec(m.body) ?? FIELD.attributes.exec(m.body))!
  const [name, setName] = useState(enumValue ? m.body : (found[1] ?? '').trim())
  const [type, setType] = useState((found[2] ?? '').trim())
  const [vis, setVis] = useState(m.vis)
  const [tags, setTags] = useState(m.tags)
  // The text is kept as the fields change; a member with nothing in it stays as it was.
  const put = (n: string, t: string, v: string, g: string[]) => {
    const body = enumValue ? n.trim() : `${n.trim()}${t.trim() ? `: ${t.trim()}` : ''}`
    if (body) onChange(joinMember({ vis: enumValue ? '' : v, tags: g, body }))
  }
  const toggle = (tag: string) => {
    const g = tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag]
    setTags(g)
    put(name, type, vis, g)
  }
  const list = `cls-types-${kind}`
  return (
    <div
      className="col-bubble nodrag nopan"
      role="dialog"
      aria-label={tr('メンバーの編集')}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation()
        if (e.nativeEvent.isComposing) return
        if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault()
          onAdd()
        } else if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'BUTTON') {
          e.preventDefault()
          onClose()
        } else if (e.key === 'Escape') onClose()
      }}
      style={{ left: Math.max(8, Math.min(x, bounds.w - 332)), top: Math.max(8, Math.min(y, bounds.h - 260)) }}
    >
      <div className="col-bubble-head">
        <div className="col-bubble-title">
          <b>{tr('メンバーの編集')}</b>
          <span className="dim">
            {title} · {at + 1}/{total}
          </span>
        </div>
        <span className="sp" />
        <button className="btn icon" disabled={at <= 0} onClick={() => onNavigate(-1)} aria-label={tr('前のメンバーを編集')} title={tr('前のメンバーを編集')}>
          <svg viewBox="0 0 24 24" className="nav-ico" aria-hidden="true">
            <path d="M6 15l6-6 6 6" />
          </svg>
        </button>
        <button className="btn icon" disabled={at >= total - 1} onClick={() => onNavigate(1)} aria-label={tr('次のメンバーを編集')} title={tr('次のメンバーを編集')}>
          <svg viewBox="0 0 24 24" className="nav-ico" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
        <button className="btn icon" onClick={onClose} aria-label={tr('閉じる')}>
          ×
        </button>
      </div>
      <div className="mem-row">
        {!enumValue && (
          <select
            value={vis}
            aria-label={tr('公開範囲')}
            onChange={(e) => {
              setVis(e.target.value)
              put(name, type, e.target.value, tags)
            }}
          >
            <option value="">·</option>
            {VIS.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        )}
        <input
          type="text"
          className="mono"
          autoFocus
          aria-label={enumValue ? tr('値') : kind === 'attributes' ? tr('名前') : tr('名前と引数')}
          placeholder={enumValue ? 'RED' : kind === 'attributes' ? 'name' : 'save(id: number)'}
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          value={name}
          onChange={(e) => {
            setName(e.target.value)
            put(e.target.value, type, vis, tags)
          }}
        />
      </div>
      {!enumValue && (
        <div className="mem-row">
          <input
            type="text"
            className="mono"
            list={list}
            aria-label={kind === 'attributes' ? tr('型') : tr('戻り値')}
            placeholder={kind === 'attributes' ? tr('型') : tr('戻り値')}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            value={type}
            onChange={(e) => {
              setType(e.target.value)
              put(name, e.target.value, vis, tags)
            }}
          />
          <datalist id={list}>
            {types.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          <button className={`btn icon${tags.includes('static') ? ' on' : ''}`} title="{static}" aria-pressed={tags.includes('static')} onClick={() => toggle('static')}>
            S
          </button>
          {kind === 'operations' && (
            <button className={`btn icon${tags.includes('abstract') ? ' on' : ''}`} title="{abstract}" aria-pressed={tags.includes('abstract')} onClick={() => toggle('abstract')}>
              A
            </button>
          )}
        </div>
      )}
    </div>
  )
}
