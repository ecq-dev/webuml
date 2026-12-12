import { useState } from 'react'
import { ToolIcon } from '../Tools'
import type { HeaderToolsProps } from '../diagrams/types'
import { tr } from '../i18n'
import { download } from '../util'
import { TaskSettingsButton } from './TaskSettings'
import { requestTaskAdd, setTaskEditMode, useTaskEditMode } from './ui'
import { tasksOf, tasksToCsv, type CsvFormat } from './tasks'
import type { TasklistDiagram } from '../types'

// The header icon of the task list: the CSV for importing the tasks into Redmine / Backlog (or for Excel). A small panel asks for the format and what to include.

const FORMATS: { id: CsvFormat; label: string; file: string }[] = [
  { id: 'redmine', label: 'Redmine', file: 'redmine' },
  { id: 'backlog', label: 'Backlog', file: 'backlog' },
  { id: 'plain', label: tr('汎用(Excel用)'), file: 'tasks' },
]
const KEY = 'webuml-task-csv'
interface Prefs {
  format: CsvFormat
  lang: 'ja' | 'en'
  withDone: boolean
}
const load = (): Prefs => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (v && FORMATS.some((f) => f.id === v.format)) return { format: v.format, lang: v.lang === 'en' ? 'en' : 'ja', withDone: v.withDone === true }
  } catch {
    /* use the defaults */
  }
  return { format: 'redmine', lang: 'ja', withDone: false }
}

export function TasklistHeader({ project, diagram, commit }: HeaderToolsProps) {
  const hideDone = diagram.type === 'tasklist' && diagram.hideDone
  const [open, setOpen] = useState<{ x: number; y: number } | null>(null)
  const [viewOpen, setViewOpen] = useState<{ x: number; y: number } | null>(null)
  const [prefs, setPrefs] = useState<Prefs>(load)
  const editMode = useTaskEditMode()
  const tasks = tasksOf(project)
  const set = (patch: Partial<Prefs>) => {
    const next = { ...prefs, ...patch }
    setPrefs(next)
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {
      /* not kept */
    }
  }
  const run = () => {
    const f = FORMATS.find((x) => x.id === prefs.format)!
    const text = tasksToCsv(project, tasks, { format: prefs.format, redmineLang: prefs.lang, includeDone: prefs.withDone })
    // The byte order mark lets Excel and the importers read the Japanese as UTF-8.
    download(`${f.file}-${project.name || 'project'}.csv`.replace(/[\\/:*?"<>|]/g, '_'), '﻿' + text, 'text/csv;charset=utf-8')
    setOpen(null)
  }
  const left = open ? Math.max(8, Math.min(open.x - 24, window.innerWidth - 340)) : 0
  const mode = diagram.type === 'tasklist' ? (diagram.viewMode ?? 'table') : 'table'
  const gantt = mode === 'gantt'
  const scale = diagram.type === 'tasklist' ? (diagram.ganttScale ?? 'day') : 'day'
  const setView = (patch: Partial<TasklistDiagram>) => commit((p) => ({ ...p, diagrams: p.diagrams.map((d) => (d.id === diagram.id && d.type === 'tasklist' ? { ...d, ...patch } : d)) }), 'tl-view')
  const viewLeft = viewOpen ? Math.max(8, Math.min(viewOpen.x - 24, window.innerWidth - 380)) : 0
  return (
    <>
      <button className="tab-add icon kind-tool" aria-label={tr('タスクを追加')} title={tr('タスクを追加')} onClick={requestTaskAdd}>
        <ToolIcon path="M12 5v14 M5 12h14" />
      </button>
      <button
        className={`tab-add icon kind-tool${editMode ? ' on' : ''}`}
        aria-label={tr('編集モード')}
        aria-pressed={editMode}
        title={tr('編集モード: 複数のタスクを選んで、まとめて削除できます')}
        onClick={() => setTaskEditMode(!editMode)}
      >
        <ToolIcon path="M4 20h4L19 9l-4-4L4 16v4z M13.5 6.5l4 4" />
      </button>
      <button
        className={`tab-add icon kind-tool${hideDone ? ' on' : ''}`}
        aria-label={tr('完了を隠す')}
        aria-pressed={hideDone}
        title={tr('完了を隠す')}
        onClick={() => commit((p) => ({ ...p, diagrams: p.diagrams.map((d) => (d.id === diagram.id && d.type === 'tasklist' ? { ...d, hideDone: !hideDone } : d)) }), 'tl-view')}
      >
        <ToolIcon path="M3 12s3.5-6 9-6c1.6 0 3 .4 4.200 1.100 M21 12s-3.500 6-9 6c-1.600 0-3-.4-4.200-1.100 M4 4l16 16" />
      </button>
      <button
        className={`tab-add icon kind-tool${mode !== 'table' ? ' on' : ''}`}
        aria-label={tr('表示形式')}
        aria-expanded={viewOpen ? true : undefined}
        title={tr('表示形式(一覧・ガントチャート・作業実績)')}
        onClick={(e) => {
          if (viewOpen) return setViewOpen(null)
          const r = e.currentTarget.getBoundingClientRect()
          setViewOpen({ x: r.left + r.width / 2, y: r.bottom })
        }}
      >
        <ToolIcon path="M4 4v16 M8 7h7 M11 12h9 M8 17h6" />
      </button>
      {viewOpen && (
        <>
          <div className="menu-scrim" onPointerDown={() => setViewOpen(null)} />
          <div
            className="bubble tool-bubble"
            role="dialog"
            aria-label={tr('表示形式')}
            style={{ left: viewLeft, top: viewOpen.y + 10, ['--arrow' as string]: `${viewOpen.x - viewLeft}px` }}
            onKeyDown={(e) => e.key === 'Escape' && setViewOpen(null)}
          >
            <div className="tool-row">
              <span>{tr('表示形式')}</span>
              <div className="chips" role="radiogroup" aria-label={tr('表示形式')}>
                {(
                  [
                    ['table', tr('一覧')],
                    ['gantt', tr('ガントチャート')],
                    ['work', tr('作業実績')],
                  ] as const
                ).map(([k, l]) => (
                  <button key={k} role="radio" aria-checked={mode === k} className={mode === k ? 'on' : ''} onClick={() => setView({ viewMode: k === 'table' ? undefined : k })}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            {gantt && (
              <div className="tool-row">
                <span>{tr('目盛り')}</span>
                <div className="chips" role="radiogroup" aria-label={tr('目盛り')}>
                  {(
                    [
                      ['day', tr('日')],
                      ['week', tr('週')],
                      ['month', tr('月')],
                    ] as const
                  ).map(([k, l]) => (
                    <button key={k} role="radio" aria-checked={scale === k} className={scale === k ? 'on' : ''} onClick={() => setView({ ganttScale: k === 'day' ? undefined : k })}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}
      <button
        className="tab-add icon kind-tool"
        aria-label={tr('CSV出力')}
        aria-expanded={open ? true : undefined}
        title={tr('CSV出力(Redmine / Backlog などへの取り込み用)')}
        onClick={(e) => {
          if (open) return setOpen(null)
          const r = e.currentTarget.getBoundingClientRect()
          setOpen({ x: r.left + r.width / 2, y: r.bottom })
        }}
      >
        <ToolIcon path="M12 4v10 M8 10l4 4 4-4 M5 18h14" />
      </button>
      {open && (
        <>
          <div className="menu-scrim" onPointerDown={() => setOpen(null)} />
          <div
            className="bubble tool-bubble tl-csv-bubble"
            role="dialog"
            aria-label={tr('CSV出力')}
            style={{ left, top: open.y + 10, ['--arrow' as string]: `${open.x - left}px` }}
            onKeyDown={(e) => e.key === 'Escape' && setOpen(null)}
          >
            <small>{tr('タスクをCSVにして、他のツールに取り込みます')}</small>
            <div className="tool-row">
              <span>{tr('出力先')}</span>
              <div className="chips" role="radiogroup" aria-label={tr('出力先')}>
                {FORMATS.map((f) => (
                  <button key={f.id} role="radio" aria-checked={prefs.format === f.id} className={prefs.format === f.id ? 'on' : ''} onClick={() => set({ format: f.id })}>
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            {prefs.format === 'redmine' && (
              <div className="tool-row">
                <span>{tr('Redmineの言語')}</span>
                <div className="chips" role="radiogroup" aria-label={tr('Redmineの言語')}>
                  {(
                    [
                      ['ja', tr('日本語')],
                      ['en', 'English'],
                    ] as const
                  ).map(([k, l]) => (
                    <button key={k} role="radio" aria-checked={prefs.lang === k} className={prefs.lang === k ? 'on' : ''} onClick={() => set({ lang: k })}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
            )}
            <label className="tl-ctl">
              <input type="checkbox" checked={prefs.withDone} onChange={(e) => set({ withDone: e.target.checked })} />
              {tr('完了したタスクも含める')}
            </label>
            <p className="dim tl-csv-note">
              {prefs.format === 'redmine' && tr('Redmineの「新しいチケットのインポート」でこのCSVを選び、列を対応づけます(トラッカーは取り込み時に選びます)。')}
              {prefs.format === 'backlog' && tr('Backlogの課題の一括登録で使います。種別・カテゴリー・状態の名前が、お使いのプロジェクトの設定と合っているか、取り込む前に確認してください。')}
              {prefs.format === 'plain' && tr('すべての項目を、見出し付きで書き出します。')}
            </p>
            <button className="btn primary" disabled={!tasks.length} onClick={run}>
              {tr('CSVをダウンロード')}
            </button>
          </div>
        </>
      )}
      {diagram.type === 'tasklist' && <TaskSettingsButton project={project} diagram={diagram} commit={commit} />}
    </>
  )
}
