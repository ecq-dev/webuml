import { useEffect, useState, useSyncExternalStore } from 'react'

// What the icons of the task list header (edit mode, add a task) tell the board of the list, which is where the tasks are shown.
let editMode = false
const listeners = new Set<() => void>()
const addRequests = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export const setTaskEditMode = (on: boolean) => {
  if (editMode === on) return
  editMode = on
  emit()
}
export const useTaskEditMode = (): boolean =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => editMode,
  )
// The board listens for the request to add a task (the header icon asks for it).
export const onTaskAddRequest = (fn: () => void) => (addRequests.add(fn), () => void addRequests.delete(fn))
export const requestTaskAdd = () => addRequests.forEach((f) => f())

// What was searched and picked in the task list is kept on this device, for each list, and is there when it is opened again (the way of grouping and ordering is in the diagram itself).
export interface TaskView {
  q: string
  pick: Record<string, string>
  // The tasks made by the AI: only those ('only'), without them ('not'), or all ('').
  ai: '' | 'only' | 'not'
}
const EMPTY: TaskView = { q: '', pick: {}, ai: '' }
const loadView = (key: string): TaskView => {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (v && typeof v === 'object')
      return {
        q: typeof v.q === 'string' ? v.q : '',
        pick: Object.fromEntries(Object.entries(v.pick && typeof v.pick === 'object' ? v.pick : {}).filter(([, x]) => typeof x === 'string' && x !== '')) as Record<string, string>,
        ai: v.ai === 'only' || v.ai === 'not' ? v.ai : '',
      }
  } catch {
    /* start empty */
  }
  return EMPTY
}
export function useStoredView(key: string): [TaskView, (patch: Partial<TaskView>) => void] {
  const [state, setState] = useState(() => ({ key, view: loadView(key) }))
  // Another list (another project or diagram): its own view.
  const view = state.key === key ? state.view : loadView(key)
  if (state.key !== key) setState({ key, view })
  useEffect(() => {
    try {
      if (!view.q && !Object.keys(view.pick).length && !view.ai) localStorage.removeItem(key)
      else localStorage.setItem(key, JSON.stringify(view))
    } catch {
      /* not kept */
    }
  }, [key, view])
  return [view, (patch) => setState((s) => ({ key, view: { ...(s.key === key ? s.view : loadView(key)), ...patch } }))]
}
