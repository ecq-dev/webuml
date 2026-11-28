import { useCallback, useRef, useState } from 'react'

const LIMIT = 100

// `normalize` runs on every committed state (keeps derived data in step with what was just edited).
export function useHistory<T>(initial: T, normalize?: (p: T, before: T) => T) {
  const [s, setS] = useState({ past: [] as T[], present: initial, future: [] as T[] })
  const last = useRef<{ key: string; t: number } | null>(null)

  // Same key within 1s replaces the present state instead of adding an undo step (typing).
  const commit = useCallback((fn: (p: T) => T, key?: string) => {
    const now = Date.now()
    const merge = !!key && last.current?.key === key && now - last.current.t < 1000
    last.current = key ? { key, t: now } : null
    setS((st) => {
      const edited = fn(st.present)
      const next = edited === st.present || !normalize ? edited : normalize(edited, st.present)
      if (next === st.present) return st
      if (merge) return { ...st, present: next, future: [] }
      return { past: [...st.past.slice(-LIMIT), st.present], present: next, future: [] }
    })
  }, [normalize])

  const live = useCallback((fn: (p: T) => T) => setS((st) => ({ ...st, present: fn(st.present) })), [])

  const checkpoint = useCallback(() => {
    last.current = null
    setS((st) => ({ past: [...st.past.slice(-LIMIT), st.present], present: st.present, future: [] }))
  }, [])

  const undo = useCallback(() => {
    last.current = null
    setS((st) =>
      st.past.length
        ? { past: st.past.slice(0, -1), present: st.past[st.past.length - 1], future: [st.present, ...st.future] }
        : st,
    )
  }, [])

  const redo = useCallback(() => {
    last.current = null
    setS((st) =>
      st.future.length
        ? { past: [...st.past, st.present], present: st.future[0], future: st.future.slice(1) }
        : st,
    )
  }, [])

  const reset = useCallback((p: T) => {
    last.current = null
    setS({ past: [], present: p, future: [] })
  }, [])

  return {
    project: s.present,
    canUndo: s.past.length > 0,
    canRedo: s.future.length > 0,
    commit,
    live,
    checkpoint,
    undo,
    redo,
    reset,
  }
}
