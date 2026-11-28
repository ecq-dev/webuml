import { Component, Suspense, type ReactNode } from 'react'
import { tr } from '../i18n'

// Around a board: while its code loads, nothing is shown yet; when it cannot be loaded (offline before the first visit, or a new release replaced the files),
// or fails while drawing, the rest of the app stays usable and the data stays safe.
export class BoardFrame extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  render() {
    if (this.state.failed)
      return (
        <div className="empty-hint" role="alert">
          {tr('この図の画面を表示できませんでした')}
          <button className="btn primary" onClick={() => window.location.reload()}>
            {tr('再読み込み')}
          </button>
        </div>
      )
    return <Suspense fallback={null}>{this.props.children}</Suspense>
  }
}
