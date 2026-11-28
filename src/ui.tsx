import { useState, type ReactNode } from 'react'
import { tr } from './i18n'

// Small building blocks shared by every panel and dialog.

// A delete button that asks once more before acting.
export function Confirm({ label, onYes }: { label: string; onYes: () => void }) {
  const [ask, setAsk] = useState(false)
  if (!ask)
    return (
      <button className="btn danger" onClick={() => setAsk(true)}>
        {label}
      </button>
    )
  return (
    <div className="row">
      <button className="btn" onClick={() => setAsk(false)}>
        {tr('やめる')}
      </button>
      <button className="btn danger" onClick={onYes}>
        {tr('削除する')}
      </button>
    </div>
  )
}

// Title row of a side panel, with its close button.
export function Header({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <header className="panel-head">
      <b>{title}</b>
      <button className="btn icon" onClick={onClose} aria-label={tr('閉じる')}>
        ×
      </button>
    </header>
  )
}

// Centred edit bubble shared by the diagrams' editors.
export function Bubble({ wide, onClose, children }: { wide?: boolean; onClose: () => void; children: ReactNode }) {
  return (
    <div
      className={`col-bubble centered uc-bubble${wide ? ' wide' : ''}`}
      role="dialog"
      onKeyDown={(ev) => {
        const tag = (ev.target as HTMLElement).tagName
        if (ev.key === 'Escape') onClose()
        // Enter closes; Enter that confirms IME text, adds a line or presses a button must not.
        else if (ev.key === 'Enter' && !ev.nativeEvent.isComposing && tag !== 'BUTTON' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          ev.preventDefault()
          onClose()
        }
      }}
    >
      {children}
    </div>
  )
}

// Free text about whatever the panel edits: every element of every diagram has one.
export function DetailField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="f">
      {tr('詳細')}
      <textarea rows={3} value={value} placeholder={tr('自由に書けます(補足、条件、決めごとなど)')} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}
