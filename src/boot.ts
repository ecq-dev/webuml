// A start that did not finish (the page was killed while the last project was being opened: a project too large for the memory of a phone) leaves a mark;
// the next start then does not open the last project by itself, so that the app can be used again and the person picks what to open.
const KEY = 'webuml-boot'
// How long after the project is shown the start counts as done.
export const BOOT_OK_AFTER = 4000

const read = () => {
  try {
    return localStorage.getItem(KEY)
  } catch {
    return null
  }
}
const write = (v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, v)
  } catch {
    /* no storage: no guard */
  }
}

// Called at the start: true when the previous start did not finish. Either way a new mark is set (unless this start is the safe one).
export function beginBoot(): { safe: boolean } {
  const safe = read() !== null
  write(safe ? null : String(Date.now()))
  return { safe }
}

// The project was opened and the page lived on: remove the mark.
export const endBoot = () => write(null)
