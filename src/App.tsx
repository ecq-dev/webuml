import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { forText, inDialog, isTyping } from './board/keys'
import { HelpDialog } from './HelpDialog'
import { shortcutOf } from './shortcuts'
import { type Viewport } from '@xyflow/react'
import { getLastId, getProject, projectIndex, putProject, setLastId } from './db'
import { beginBoot, BOOT_OK_AFTER, endBoot } from './boot'
import { ChatPane } from './ai/ChatPane'
import { ConflictDialog, ServerDialog } from './sync/ServerDialog'
import { getPending, getServer } from './sync/store'
import { MembersDialog } from './sync/MembersDialog'
import { BranchPanel } from './sync/BranchBar'
import { useSync, type SyncStatus } from './sync/useSync'
import { BoardFrame } from './board/BoardFrame'
import { ObjectStyleProvider } from './style/ObjectStyle'
import { DocProvider } from './docs/DocContext'
import { TaskDialog } from './tasks/TaskDialog'
import { ensureTasklist, tasksOf } from './tasks/tasks'
import { DocPane } from './docs/DocPane'
import { DIAGRAM_DOC } from './docs/normalize'
import { NoteNavContext } from './board/notes'
import { NewDiagramDialog } from './NewDiagramDialog'
import { KINDS, kindOf } from './diagrams'
import { preloadBoards } from './diagrams/lazyBoard'
import { removeDiagram } from './diagrams/links'
import type { BoardHandle, Prefs } from './diagrams/types'
import { CodePane } from './ide/CodePane'
import { printDiagram } from './print'
import { SelectModeButton, ToolBubble, ToolsButton } from './Tools'
import { DiagramsDialog, ExportDialog, isCode } from './Dialogs'
import { captureSvg, waitForFrame } from './exportImage'
import type { Shot } from './projectHtml'
import { ProjectDialog } from './sync/ProjectsDialog'
import { ImportDialog } from './ImportDialog'
import { ToolIcon } from './Tools'
import type { ImportResult } from './plugins/types'
import { buildInput } from './plugins/convert'
import { PluginProvider, usePlugins, type ActionRef } from './plugins/PluginProvider'
import { PluginsDialog } from './plugins/PluginsDialog'
import { ActionDialog } from './plugins/ActionDialog'
import { newProject, parseProject } from './project'
import { sampleProject } from './sample'
import { syncKeys } from './diagrams/er/model'
import { uid } from './util'
import { Tabs } from './Tabs'
import { FILE_EXT, type Diagram, type DiagramType, type DisplayMode, type Project } from './types'
import { useHistory } from './useHistory'
import { stamp } from './stamps'
import { pruneOrphans } from './prune'
import { tr } from './i18n'

type Ui = { open: string[]; active: string | null }
const BOOT = newProject('')
const uiKey = (id: string) => `webuml-ui:${id}`

function readUi(p: Project): Ui {
  let r: Partial<Ui> = {}
  try {
    r = JSON.parse(localStorage.getItem(uiKey(p.id)) || '{}')
  } catch {
    /* ignore */
  }
  const ids = new Set(p.diagrams.map((d) => d.id))
  const open = (r.open ?? []).filter((i) => ids.has(i))
  if (!open.length && p.diagrams[0]) open.push(p.diagrams[0].id)
  return { open, active: r.active && open.includes(r.active) ? r.active : (open[0] ?? null) }
}

const SYNC_LABEL: Partial<Record<SyncStatus, () => string>> = {
  syncing: () => tr('サーバーと通信中…'),
  conflict: () => tr('サーバーの変更とぶつかっています'),
  offline: () => tr('オフライン(サーバーにつながっていません)'),
  signedout: () => tr('サーバーにログインしてください'),
  error: () => tr('サーバーと同期できません'),
  readonly: () => tr('閲覧のみ(変更はサーバーに送られません)'),
}

function Editor() {
  const h = useHistory<Project>(BOOT, (p, before) => pruneOrphans(stamp(before, syncKeys(p))))
  const { project, commit, live } = h
  const [ready, setReady] = useState(false)
  const [storageError, setStorageError] = useState('')
  const [bootNote, setBootNote] = useState('')
  const [saveState, setSaveState] = useState('')
  const [ui, setUi] = useState<Ui>({ open: [], active: null })
  const [firstPick, setFirstPick] = useState(false)
  // Signed in from the project panel: the panel opens again on the server's projects once the sign-in is done.
  const [checkoutNext, setCheckoutNext] = useState(false)
  const [dialog, setDialog] = useState<'project' | 'export' | 'code' | 'new-diagram' | 'diagrams' | 'project-new' | 'plugins' | 'server' | 'members' | 'branches' | 'help' | null>(() =>
    !getServer() && getPending() ? 'server' : null,
  )
  const [imported, setImported] = useState<{ data: ImportResult; source: string } | null>(null)
  // A project action that needs choices or a file first (options / file) opens its dialog.
  const [ask, setAsk] = useState<ActionRef | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const projectInput = useRef<HTMLInputElement>(null)
  const [fileError, setFileError] = useState('')
  const picking = useRef<ActionRef | null>(null)
  const [display, setDisplay] = useState<DisplayMode>(() => (localStorage.getItem('er-display') as DisplayMode) || 'both')
  const [showNotNull, setShowNotNull] = useState(() => localStorage.getItem('er-not-null') === '1')
  const saved = useRef<Project>(BOOT)
  const latest = useRef(project)
  const viewports = useRef<Record<string, Viewport>>({})
  const boardApi = useRef<BoardHandle | null>(null)
  const diagramOpen = useRef(false)
  const [copyMode] = useState(false)
  const [tools, setTools] = useState<{ x: number; y: number } | null>(null)
  const [selectMode, setSelectMode] = useState(false)
  // The code pane beside the diagram (kinds whose text can be edited).
  const [codeOpen, setCodeOpen] = useState(false)
  // The detailed design (Markdown) of one object, in a pane at the right.
  const [docOpen, setDocOpen] = useState(false)
  // The pane was opened with F3 (to write): the cursor goes into it.
  const [docWrite, setDocWrite] = useState(false)
  useEffect(() => {
    if (!docOpen) setDocWrite(false)
  }, [docOpen])
  // The object the pane shows: the one chosen last (it follows the choice).
  const [docId, setDocId] = useState<string | null>(null)
  // The AI pane: a conversation that designs the diagrams.
  const [aiOpen, setAiOpen] = useState(false)
  // A task being registered from an object (or the diagram itself: DIAGRAM_DOC) of the open diagram.
  const [taskFor, setTaskFor] = useState<string | null>(null)
  // The "fingers = pan only" switch is hidden; fingers always move and connect.
  const prefs: Prefs = { display, showNotNull, copyMode, fingerPan: false, selectMode }
  useEffect(() => {
    latest.current = project
  }, [project])
  useEffect(() => {
    try {
      localStorage.setItem('er-not-null', showNotNull ? '1' : '0')
    } catch {
      /* ignore */
    }
  }, [showNotNull])
  useEffect(() => {
    try {
      localStorage.setItem('er-display', display)
    } catch {
      /* ignore */
    }
  }, [display])
  const openDiagrams = ui.open.flatMap((id) => project.diagrams.find((d) => d.id === id) ?? [])
  const diagram: Diagram | undefined = project.diagrams.find((d) => d.id === ui.active) ?? openDiagrams[0]
  diagramOpen.current = !!diagram
  const diagramId = diagram?.id ?? null
  useEffect(() => setDocId(null), [project.id, diagramId])

  useEffect(() => {
    if (!ready) return
    try {
      localStorage.setItem(uiKey(project.id), JSON.stringify({ open: openDiagrams.map((d) => d.id), active: diagramId }))
    } catch {
      /* ignore */
    }
  })
  const load = useCallback(
    // `keepView`: the same project with changes from the server: the open tabs and the view stay, and the diagrams that are new are opened.
    (p: Project, keepView?: boolean) => {
      const before = latest.current
      saved.current = p
      h.reset(p)
      if (keepView) {
        setUi((u) => {
          const alive = new Set(p.diagrams.map((d) => d.id))
          const had = new Set(before.diagrams.map((d) => d.id))
          const open = [...u.open.filter((i) => alive.has(i)), ...p.diagrams.filter((d) => !had.has(d.id)).map((d) => d.id)]
          return open.length ? { open, active: u.active && open.includes(u.active) ? u.active : open[0] } : readUi(p)
        })
      } else {
        setUi(readUi(p))
        viewports.current = {}
      }
      setLastId(p.id)
    },
    // eslint-disable-next-line
    [h.reset],
  )

  const booted = useRef(false)
  const bootShown = useRef(false)
  useEffect(() => {
    if (booted.current) return
    booted.current = true
    ;(async () => {
      try {
        // Only the project to open is read (not all of them). After a start that did not finish, none is opened by itself.
        const boot = beginBoot()
        if (boot.safe) {
          setBootNote(tr('前回、プロジェクトを開く途中で止まったため、自動では開いていません。下の一覧から、開くプロジェクトを選んでください。'))
          load(sampleProject())
          setDialog('project')
        } else {
          const lastId = getLastId()
          let first = lastId ? await getProject(lastId) : undefined
          if (!first) {
            const index = await projectIndex()
            if (!index.count) {
              first = sampleProject()
              await putProject(first)
            } else first = index.newest ? await getProject(index.newest) : undefined
          }
          load(first ?? sampleProject())
          setTimeout(endBoot, BOOT_OK_AFTER)
        }
      } catch {
        setStorageError(tr('このブラウザでは保存領域(IndexedDB)が使えません。編集内容は閉じると消えます。'))
        load(sampleProject())
        endBoot()
      }
      bootShown.current = true
      setReady(true)
    })()
  }, [load])

  // The server (only when one is set up): the open project is kept in step with it.
  const sync = useSync(project, ready, load)
  useEffect(() => {
    if (checkoutNext && sync.server && dialog === 'server') setDialog('project')
    if (dialog === null) setCheckoutNext(false)
  }, [checkoutNext, sync.server, dialog])
  const [conflictShown, setConflictShown] = useState(true)
  useEffect(() => {
    if (sync.status !== 'conflict') setConflictShown(true)
  }, [sync.status])

  useEffect(() => {
    if (!ready || storageError || project === saved.current) return
    setSaveState(tr('保存中…'))
    const t = setTimeout(async () => {
      try {
        await putProject({ ...project, updatedAt: Date.now() })
        saved.current = project
        setSaveState(tr('保存済み'))
      } catch {
        setSaveState(tr('保存に失敗しました'))
      }
    }, 400)
    return () => clearTimeout(t)
  }, [project, ready, storageError])

  const flush = useCallback(async () => {
    const p = latest.current
    if (storageError || p === saved.current) return
    await putProject({ ...p, updatedAt: Date.now() })
    saved.current = p
  }, [storageError])

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState !== 'hidden') return
      // Put away after the project was shown: that start is over.
      if (bootShown.current) endBoot()
      flush().catch(() => {})
    }
    document.addEventListener('visibilitychange', onHide)
    return () => document.removeEventListener('visibilitychange', onHide)
  }, [flush])

  // What each key of SHORTCUTS (src/shortcuts.ts) does here. A handler returns false to leave the key alone (nothing to do now).
  const toggleDialog = (name: NonNullable<typeof dialog>) => setDialog((d) => (d === name ? null : name))
  // A key of the view goes to the open diagram; with none open it is left alone.
  const view = (k: 'zoomIn' | 'zoomOut' | 'fit') => {
    const run = boardApi.current?.[k]
    if (!run) return false
    run()
  }
  const handlers: Record<string, (e: KeyboardEvent) => boolean | void> = {
    help: () => toggleDialog('help'),
    diagrams: () => toggleDialog('diagrams'),
    ai: () => setAiOpen((v) => !v),
    // The branches are of a project saved on the server.
    branches: () => (sync.link ? toggleDialog('branches') : false),
    newDiagram: () => toggleDialog('new-diagram'),
    export: () => toggleDialog('export'),
    openFile: () => projectInput.current?.click(),
    print: () => print(),
    doc: () => {
      setDocWrite(!docOpen)
      setDocOpen(!docOpen)
    },
    // F2 is Enter: edit the chosen object (the board that holds it answers the Enter key). With an edit panel open, F2 closes it (the Escape of the panel).
    enter: () => {
      const panel = document.querySelector('.col-bubble:not(.picker)')
      if (panel) {
        panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
        return
      }
      if (isTyping(document.activeElement)) return false
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))
    },
    // Shift+Space: the list of what already exists, to place on the open diagram. Not while typing in another field.
    pick: (e) => {
      const el = e.target as HTMLElement
      if (isTyping(el) && !el.closest('.picker')) return false
      // With no diagram open there is nothing to place on: the list of diagrams opens instead.
      if (!diagramOpen.current) return toggleDialog('diagrams')
      if (!boardApi.current?.openPicker) return false
      boardApi.current.openPicker()
    },
    // + / - / =: the view of the open diagram.
    zoomIn: () => view('zoomIn'),
    zoomOut: () => view('zoomOut'),
    fit: () => view('fit'),
    // Alt+Enter: the panel of what can be added new (what a double click on an empty spot shows).
    add: () => {
      if (!diagramOpen.current || !boardApi.current?.openAdd) return false
      boardApi.current.openAdd()
    },
  }
  // M: the same as F3 (not while a dialog is open; typing in a field is left to the text, as the entry has no `typing`).
  handlers.docKey = (e) => {
    if (inDialog()) return false
    return handlers.doc(e)
  }
  // A: the same panel as the [+] at the top right, with or without something chosen (not while a panel is open).
  handlers.addKey = () => {
    if (!diagramOpen.current || !boardApi.current?.openAdd) return false
    if (inDialog() || document.querySelector('.col-bubble')) return false
    boardApi.current.openAdd()
  }
  // F8: a memo about the chosen thing (or in the middle of the stage). Not while a dialog or a panel is open.
  handlers.memo = () => {
    if (!diagramOpen.current || !boardApi.current?.addMemo) return false
    if (inDialog() || document.querySelector('.col-bubble')) return false
    boardApi.current.addMemo()
  }
  // X takes the chosen ones off the diagram; Shift+X deletes them from the project.
  const removeChosen = (purge: boolean) => {
    if (!diagramOpen.current || !boardApi.current?.removeChosen) return false
    if (inDialog() || document.querySelector('.col-bubble')) return false
    return boardApi.current.removeChosen(purge)
  }
  handlers.removeKey = () => removeChosen(false)
  handlers.purgeKey = () => removeChosen(true)
  const handlersRef = useRef(handlers)
  handlersRef.current = handlers
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = shortcutOf(e)
      const run = s && handlersRef.current[s.id]
      if (s && run && (s.typing || !isTyping(e.target))) {
        if (run(e) !== false) {
          e.preventDefault()
          return
        }
      }
      // Undo / redo of the diagram: not while text is written (an editor has its own undo).
      if (forText(e)) return
      if (!(e.metaKey || e.ctrlKey)) return
      const k = e.key.toLowerCase()
      if (k === 'z') {
        e.preventDefault()
        if (e.shiftKey) h.redo()
        else h.undo()
      } else if (k === 'y') {
        e.preventDefault()
        h.redo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [h])

  const activate = (id: string) => setUi((u) => ({ open: u.open.includes(id) ? u.open : [...u.open, id], active: id }))
  // The pictures of all the diagrams, for the project HTML: each diagram is shown on the canvas in turn (without opening a tab), drawn, and the screen is put back as it was.
  const captureAll = async (progress: (n: number, total: number) => void) => {
    const saved = ui
    const out = new Map<string, Shot & { text: string }>()
    try {
      for (const [i, d] of project.diagrams.entries()) {
        progress(i + 1, project.diagrams.length)
        // The task list is not drawn on the canvas.
        if (d.type === 'tasklist') continue
        setUi((u) => ({ ...u, active: d.id }))
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
        if (!(await waitForFrame(d.id))) continue
        const c = await captureSvg()
        if (c) out.set(d.id, c)
      }
    } finally {
      setUi(saved)
    }
    return out
  }
  const closeTab = (id: string) =>
    setUi((u) => {
      const open = u.open.filter((i) => i !== id)
      const idx = u.open.indexOf(id)
      return { open, active: u.active === id ? (open[Math.min(idx, open.length - 1)] ?? null) : u.active }
    })
  const reorderTab = (id: string, toIndex: number) =>
    setUi((u) => {
      const rest = u.open.filter((i) => i !== id)
      rest.splice(toIndex, 0, id)
      return { ...u, open: rest }
    })
  const addDiagram = (type: DiagramType, name?: string) => {
    const kind = KINDS[type]
    const d = kind.create(name ?? `${kind.label}${project.diagrams.filter((x) => x.type === type).length + 1}`)
    commit((p) => ({ ...p, diagrams: [...p.diagrams, d] }))
    activate(d.id)
  }
  // The chosen kind replaces the empty diagram a new project begins with.
  const startWith = (type: DiagramType) => {
    if (project.diagrams.length === 1 && project.diagrams[0].type === type) return
    const kind = KINDS[type]
    const d = kind.create(`${kind.label}1`)
    commit((p) => ({ ...p, diagrams: [d] }))
    activate(d.id)
  }
  const renameDiagram = (id: string, name: string) => commit((p) => ({ ...p, diagrams: p.diagrams.map((d) => (d.id === id ? { ...d, name } : d)) }))
  const copyDiagram = (id: string) => {
    const src = project.diagrams.find((d) => d.id === id)
    if (!src) return
    const copy = { ...structuredClone(src), id: uid(), name: tr('{name}のコピー', { name: src.name }) }
    commit((p) => ({ ...p, diagrams: [...p.diagrams, copy] }))
    activate(copy.id)
  }
  // The task list diagram (one per project): opened, and made first when the project has none.
  const openTaskList = () => {
    const made = ensureTasklist(latest.current)
    if (made.project !== latest.current) commit(() => made.project)
    activate(made.id)
  }
  // How many tasks each object of the open diagram has (the whole diagram under DIAGRAM_DOC).
  const taskCounts = useMemo(() => {
    const out: Record<string, number> = {}
    for (const t of tasksOf(project)) if (t.origin && t.origin.diagramId === diagram?.id) out[t.origin.objectId || DIAGRAM_DOC] = (out[t.origin.objectId || DIAGRAM_DOC] ?? 0) + 1
    return out
  }, [project, diagram?.id])
  const deleteDiagram = (id: string) => {
    commit((p) => removeDiagram(p, id))
    closeTab(id)
  }

  const openProject = async (p: Project, created = false) => {
    try {
      await flush()
    } catch {
      /* the previous project stays in IndexedDB as last saved */
    }
    load(p)
    // A new project asks which diagram to start with; it begins with an empty ER diagram otherwise.
    setFirstPick(created)
    setDialog(created ? 'new-diagram' : null)
  }

  const plugins = usePlugins()
  // An action with choices or a .webuml file opens its dialog; one with a plain file asks for it first; the rest run at once.
  const launch = (ref: ActionRef) => {
    if (ref.action.options || ref.action.file?.as) setAsk(ref)
    else if (ref.action.file) {
      picking.current = ref
      if (fileInput.current) fileInput.current.accept = ref.action.file.accept
      fileInput.current?.click()
    } else plugins.run(ref, buildInput(project, diagram ?? null, ref.action))
  }
  // Plugin actions for the whole project (tool bubble). Actions for the open ER diagram go to its header bar.
  const diagramPlugins = (diagram && kindOf(diagram).tablePlugins ? plugins.actionsFor('diagram') : []).map((ref) => ({
    key: `${ref.plugin.pkg.id}:${ref.action.id}`,
    label: tr(ref.action.label),
    icon: ref.action.icon,
    onClick: () => launch(ref),
  }))
  // Plugin actions for the whole project sit with the system icons, next to the plugin store.
  const PLUGIN_ICON = 'M10 4a2 2 0 114 0v2h4v4h2a2 2 0 110 4h-2v4h-4v-2a2 2 0 10-4 0v2H6v-4H4a2 2 0 110-4h2V6h4z'
  const projectPluginIcons = plugins.actionsFor('project').map((ref) => (
    <button key={`${ref.plugin.pkg.id}:${ref.action.id}`} className="tab-add icon" aria-label={tr(ref.action.label)} title={tr(ref.action.label)} onClick={() => launch(ref)}>
      <ToolIcon path={ref.action.icon ?? PLUGIN_ICON} />
    </button>
  ))

  // System plugins: icons in the header bar. An action that declares `file` asks for a file first.
  const systemActions = plugins.actionsFor('system')
  const runWithFile = (ref: ActionRef, file?: File) =>
    plugins.run(ref, { ...buildInput(project, diagram ?? null, ref.action), ...(file ? { file } : {}) }, { onImport: (data, name) => setImported({ data, source: name }) })
  const systemIcons = systemActions.map((ref) => (
    <button key={`${ref.plugin.pkg.id}:${ref.action.id}`} className="tab-add icon" aria-label={tr(ref.action.label)} title={tr(ref.action.label)} onClick={() => launch(ref)}>
      <ToolIcon path={ref.action.icon ?? 'M10 4a2 2 0 114 0v2h4v4h2a2 2 0 110 4h-2v4h-4v-2a2 2 0 10-4 0v2H6v-4H4a2 2 0 110-4h2V6h4z'} />
    </button>
  ))

  // Project file: open a .webuml straight from the header, and download the current project as one.
  const openProjectFile = async (f: File) => {
    try {
      const p = parseProject(await f.text())
      await putProject(p)
      await openProject(p)
    } catch (e) {
      setFileError(e instanceof Error ? e.message : tr('読み込めませんでした'))
      window.setTimeout(() => setFileError(''), 4000)
    }
  }
  const print = () => {
    printDiagram().catch(() => {
      setFileError(tr('印刷できませんでした'))
      window.setTimeout(() => setFileError(''), 4000)
    })
  }
  const projectIcons = (
    <>
      <button className="tab-add icon" aria-label={tr('取り消し')} title={tr('取り消し(Ctrl+Z)')} disabled={!h.canUndo} onClick={h.undo}>
        <ToolIcon path="M9 6L4 11l5 5 M4 11h10a6 6 0 010 8h-3" />
      </button>
      <button className="tab-add icon" aria-label={tr('進む')} title={tr('進む(Ctrl+Shift+Z)')} disabled={!h.canRedo} onClick={h.redo}>
        <ToolIcon path="M15 6l5 5-5 5 M20 11H10a6 6 0 000 8h3" />
      </button>
      <SelectModeButton on={selectMode} onToggle={() => setSelectMode((v) => !v)} />
      {diagram && (
        <button
          className={`tab-add icon${docOpen ? ' on' : ''}`}
          aria-label={tr('詳細')}
          aria-pressed={docOpen}
          title={tr('選んだオブジェクトの詳細(Markdown)の表示・非表示(F3)')}
          onClick={() => setDocOpen((v) => !v)}
        >
          <ToolIcon path="M6 3h9l4 4v14H6z M14 3v5h5 M9 12h7 M9 16h7" />
        </button>
      )}
      {diagram && kindOf(diagram).code && (
        <button
          className={`tab-add icon${codeOpen ? ' on' : ''}`}
          aria-label={tr('コード編集')}
          aria-pressed={codeOpen}
          title={tr('コード編集の表示・非表示(図とコードを連動して編集)')}
          onClick={() => setCodeOpen((v) => !v)}
        >
          <ToolIcon path="M3 5h18v14H3z M14 5v14 M6 9h5 M6 13h4" />
        </button>
      )}
    </>
  )

  const kind = diagram ? kindOf(diagram) : null

  // The other kinds' screens are fetched once the app is up.
  useEffect(() => {
    const t = setTimeout(preloadBoards, 2000)
    return () => clearTimeout(t)
  }, [])

  return (
    <div className="app">
      {storageError && <div className="warn">{storageError}</div>}
      {bootNote && (
        <div className="warn" onClick={() => setBootNote('')}>
          {bootNote}
        </div>
      )}
      {fileError && (
        <div className="warn" role="alert">
          {fileError}
        </div>
      )}
      <Tabs
        context={
          diagram && (kind?.HeaderTools || kindOf(diagram).exports.some(isCode)) ? (
            <>
              {kind?.HeaderTools && <kind.HeaderTools project={project} diagram={diagram} commit={commit} prefs={prefs} plugins={diagramPlugins} setDisplay={setDisplay} setShowNotNull={setShowNotNull} apiRef={boardApi} />}
              {/* Code generation belongs to the diagram: shown when the open diagram can produce code. */}
              {kindOf(diagram).exports.some(isCode) && (
                <button className="tab-add icon kind-tool" aria-label={tr('コード生成')} title={tr('コード生成')} onClick={() => setDialog('code')}>
                  <ToolIcon path="M8 7l-5 5 5 5 M16 7l5 5-5 5 M14 5l-4 14" />
                </button>
              )}
            </>
          ) : null
        }
        system={
          <>
            {projectIcons}
            {projectPluginIcons}
            {systemIcons}
          </>
        }
        afterAdd={
          <button className="tab-add icon" onClick={() => setDialog('diagrams')} aria-label={tr('図を開く(一覧)')} title={tr('図を開く(一覧から選ぶ。F7)')}>
            <ToolIcon path="M3 19V6h6l2 2h8v3 M3 19l3-8h17l-3 8z" />
          </button>
        }
        trailing={
          <>
            <button className={`tab-add icon${aiOpen ? ' on' : ''}`} aria-label={tr('AIと設計')} aria-pressed={aiOpen} title={tr('AIと会話しながら設計する')} onClick={() => setAiOpen((v) => !v)}>
              <ToolIcon path="M4 5h16v11H9l-5 4z M8 9h8 M8 12h5" />
            </button>
            <ToolsButton open={!!tools} onToggle={(x, y) => setTools((t) => (t ? null : { x, y }))} />
          </>
        }
        diagrams={openDiagrams}
        activeId={diagramId}
        onSelect={activate}
        onClose={closeTab}
        onAdd={() => setDialog('new-diagram')}
        onRename={renameDiagram}
        onReorder={reorderTab}
      />

      <div className="work">
        <div className="stage" data-diagram={diagram?.id}>
          {ready && diagram && kind && (
            <BoardFrame key={`${project.id}:${diagram.id}`}>
              <NoteNavContext.Provider value={{ current: diagram.id, diagrams: project.diagrams.map((d) => ({ id: d.id, name: d.name, icon: KINDS[d.type].icon })), open: activate }}>
                <DocProvider
                  diagram={diagram}
                  select={setDocId}
                  show={(id) => {
                    setDocId(id)
                    setDocOpen(true)
                  }}
                  toggle={(id) => {
                    if (docOpen && docId === id) return setDocOpen(false)
                    setDocId(id)
                    setDocOpen(true)
                  }}
                  removeDiagram={() => deleteDiagram(diagram.id)}
                  task={setTaskFor}
                  taskCounts={taskCounts}
                >
                  <ObjectStyleProvider diagram={diagram} commit={commit}>
                    <kind.Board
                      project={project}
                      diagram={diagram}
                      commit={commit}
                      live={live}
                      checkpoint={h.checkpoint}
                      prefs={prefs}
                      viewports={viewports}
                      apiRef={boardApi}
                      openDiagram={activate}
                    />
                  </ObjectStyleProvider>
                </DocProvider>
              </NoteNavContext.Provider>
            </BoardFrame>
          )}
          {!diagram && (
            <div className="empty-hint">
              {tr('開いている図がありません')}
              <button className="btn primary" onClick={() => setDialog('diagrams')}>
                {tr('図の一覧を開く')}
              </button>
            </div>
          )}
          {selectMode && <div className="mode-badge">{tr('選択モード: ドラッグで範囲選択、タップで追加(移動は2本指)')}</div>}
          <div className="status">{[saveState, SYNC_LABEL[sync.status]?.()].filter(Boolean).join(' / ')}</div>
          <button className="branch-name" title={sync.link ? tr('コミット・Push・Pull・ブランチ') : tr('コミット・ブランチ')} onClick={() => setDialog('branches')}>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M6 3v12 M18 9a3 3 0 100-6 3 3 0 000 6z M6 21a3 3 0 100-6 3 3 0 000 6z M18 9c0 6-12 3-12 6" />
              </svg>
              {project.name}
              {sync.dirty && <i className="git-dot" title={tr('コミットしていない変更があります')} />}
              {sync.ahead > 0 && <i className="git-mark" title={tr('Pushしていないコミット: {n}', { n: sync.ahead })}>↑{sync.ahead}</i>}
              {sync.behind && <i className="git-mark attn" title={tr('サーバーに新しい変更があります(Pull で取り込めます)')}>↓</i>}
            </button>
        </div>
        {aiOpen && <ChatPane key={project.id} project={project} server={sync.server} activeId={diagramId} live={live} commit={commit} onOpen={activate} onClose={() => setAiOpen(false)} />}
        {docOpen && diagram && (
          <DocPane key={`${project.id}:${diagram.id}:${docId ?? DIAGRAM_DOC}`} project={project} diagram={diagram} commit={commit} id={docId ?? DIAGRAM_DOC} onClose={() => setDocOpen(false)} edit={docWrite} />
        )}
        {codeOpen && diagram && kind?.code && <CodePane key={`${project.id}:${diagram.id}`} project={project} diagram={diagram} kind={kind} commit={commit} onClose={() => setCodeOpen(false)} />}
      </div>

      {tools && (
        <ToolBubble
          x={tools.x}
          y={tools.y}
          projectName={project.name}
          onClose={() => setTools(null)}
        >
          <div className="tool-grid" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
            {[
              { label: tr('新規'), title: tr('新規プロジェクト'), path: 'M5 3h9l5 5v13H5z M12 11v6 M9 14h6', off: false, run: () => setDialog('project-new') },
              { label: tr('開く'), title: tr('プロジェクトファイル({FILE_EXT})を開く', { FILE_EXT }), path: 'M3 6h6l2 2h10v11H3z', off: false, run: () => projectInput.current?.click() },
              { label: tr('書き出し'), title: tr('書き出し(プロジェクトファイル・画像・PDF)'), path: 'M12 3v12 M7 10l5 5 5-5 M4 20h16', off: false, run: () => setDialog('export') },
              { label: tr('印刷'), title: tr('印刷(Ctrl+P)'), path: 'M7 9V3h10v6 M7 17H4v-7h16v7h-3 M7 14h10v7H7z', off: !diagram, run: print },
              { label: tr('プロジェクト'), title: tr('プロジェクト(一覧・開く・サーバーに保存して共有・メンバー・保存点)'), path: 'M12 3l9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5', off: false, run: () => setDialog('project') },
              // Plugins run in a sandboxed frame with inline script, which the extension's page policy does not allow.
              ...(import.meta.env.VITE_EXTENSION
                ? []
                : [{ label: tr('プラグイン'), title: tr('プラグインマーケットストア'), path: 'M4 9l2-5h12l2 5 M4 9v11h16V9 M4 9h16 M10 20v-5h4v5', off: false, run: () => setDialog('plugins') }]),
              {
                label: tr('サポート'),
                title: tr('サポート(紹介ページを、ブラウザで開く)'),
                path: 'M9.5 11.5a2.5 2.5 0 105 0 2.5 2.5 0 10-5 0 M5.5 21c0-3.2 2.8-5.5 6.5-5.5s6.5 2.3 6.5 5.5 M6 11a6 6 0 0112 0 M4.5 10.5H6v3H4.5z M18 10.5h1.5v3H18z',
                off: false,
                run: () => window.open('https://www.ecq.jp/webuml/', '_blank', 'noopener,noreferrer'),
              },
            ].map((t) => (
              <button
                key={t.label}
                className="btn"
                title={t.title}
                aria-label={t.title}
                disabled={t.off}
                onClick={() => {
                  setTools(null)
                  t.run()
                }}
              >
                <ToolIcon path={t.path} />
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </ToolBubble>
      )}
      {(dialog === 'project' || dialog === 'project-new') && (
        <ProjectDialog startNew={dialog === 'project-new'} startServer={checkoutNext} current={project} sync={sync} onSignIn={() => (setCheckoutNext(true), setDialog('server'))} onMembers={sync.link ? () => setDialog('members') : undefined} onOpen={openProject} onRenameCurrent={(name) => commit((p) => ({ ...p, name }))} onClose={() => setDialog(null)} />
      )}
      {dialog === 'help' && <HelpDialog onClose={() => setDialog(null)} />}
      {dialog === 'plugins' && <PluginsDialog onClose={() => setDialog(null)} />}
      {dialog === 'members' && <MembersDialog project={project} sync={sync} onServer={() => setDialog('server')} onClose={() => setDialog(null)} />}
      {dialog === 'branches' && <BranchPanel sync={sync} current={project} onOpen={(p) => openProject(p)} onClose={() => setDialog(null)} />}
      {dialog === 'server' && <ServerDialog sync={sync} onClose={() => setDialog(null)} />}
      {sync.status === 'conflict' && conflictShown && dialog !== 'server' && <ConflictDialog sync={sync} onClose={() => setConflictShown(false)} />}
      <input
        ref={fileInput}
        type="file"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f && picking.current) runWithFile(picking.current, f)
        }}
      />
      <input
        ref={projectInput}
        type="file"
        accept={`${FILE_EXT},.json,application/json`}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) openProjectFile(f)
        }}
      />
      {ask && (
        <ActionDialog
          project={project}
          diagram={diagram}
          reference={ask}
          onRun={(input) => plugins.run(ask, input, { onImport: (data, name) => setImported({ data, source: name }) })}
          onClose={() => setAsk(null)}
        />
      )}
      {imported && <ImportDialog project={project} commit={commit} data={imported.data} source={imported.source} onClose={() => setImported(null)} />}
      {dialog === 'new-diagram' && (
        <NewDiagramDialog current={firstPick ? undefined : diagram?.type} first={firstPick} onNew={firstPick ? startWith : addDiagram} onClose={() => (setFirstPick(false), setDialog(null))} />
      )}
      {dialog === 'code' && <ExportDialog codeOnly project={project} diagram={diagram ?? null} display={display} onClose={() => setDialog(null)} />}
      {dialog === 'export' && <ExportDialog project={project} diagram={diagram ?? null} display={display} captureAll={captureAll} onClose={() => setDialog(null)} />}
      {dialog === 'diagrams' && (
        <DiagramsDialog diagrams={project.diagrams} activeId={diagramId} onOpen={activate} onCopy={copyDiagram} onRename={renameDiagram} onDelete={deleteDiagram} onClose={() => setDialog(null)} />
      )}
      {taskFor !== null && diagram && <TaskDialog key={`${diagram.id}:${taskFor}`} project={project} diagram={diagram} objectId={taskFor} commit={commit} onOpenList={openTaskList} onClose={() => setTaskFor(null)} />}
    </div>
  )
}

export default function App() {
  return (
    <PluginProvider>
      <Editor />
    </PluginProvider>
  )
}
