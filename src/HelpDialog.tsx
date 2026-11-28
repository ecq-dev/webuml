import { Modal } from './Dialogs'
import { tr } from './i18n'
import { GROUP_LABEL, keyText, SHORTCUTS, type KeyGroup } from './shortcuts'

const GROUPS: KeyGroup[] = ['global', 'diagram', 'object']

// The keys of the app (F1): made from SHORTCUTS, so it is always as the keys are.
export function HelpDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal title={tr('ヘルプ')} onClose={onClose} wide>
      {GROUPS.map((g) => (
        <section key={g} className="help-group">
          <h3>{GROUP_LABEL[g]()}</h3>
          <dl className="help-keys">
            {SHORTCUTS.filter((s) => s.group === g).map((s) => (
              <div key={s.id} className="help-row">
                <dt>
                  {(s.show ?? s.keys).map((k, i) => (
                    <span key={i}>
                      {i > 0 && <span className="dim"> / </span>}
                      <kbd>{keyText(k)}</kbd>
                    </span>
                  ))}
                </dt>
                <dd>{s.label()}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <p className="dim">{tr('図の空いている所をダブルクリック(ダブルタップ)すると、新規追加のアイコンが出ます。右上の 🔍 は既存から選んで追加、＋ は新規追加です')}</p>
    </Modal>
  )
}
