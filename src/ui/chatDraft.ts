// Unfinished work on the add-project, new-task and ask screens, kept on the device so that a reload (an iPhone often
// reloads a page while the person is in another app, such as their AI chat) brings back the text and the step.
// Cleared when the screen is left on purpose. Never part of a backup; nothing here leaves the device.
const KEY = 'network-map-draft'
const DAY = 24 * 60 * 60 * 1000
export type DraftScreen = 'add' | 'newTask' | 'ask'
interface Draft { screen: DraftScreen; saved: number; data: Record<string, unknown> }

function read(): Draft | null {
  let d
  try { d = JSON.parse(localStorage.getItem(KEY) ?? 'null') } catch { /* damaged: dropped below */ }
  if (d === null) return null
  if (d && typeof d === 'object' && ['add', 'newTask', 'ask'].includes(d.screen) && typeof d.saved === 'number' && Date.now() - d.saved < DAY && d.data && typeof d.data === 'object') return d
  clearDraft() // old or damaged work is deleted, not just hidden
  return null
}
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null
/** A saved list is used only if every item looks right; otherwise the screen starts at its first step. */
export const listOf = <T,>(v: unknown, ok: (x: Record<string, unknown>) => boolean) => (Array.isArray(v) && v.every((x) => isObject(x) && ok(x)) ? v as T[] : null)
// Set in the tab that saved the work. sessionStorage survives a reload of that tab but is not shared with other tabs,
// so opening the app in a second tab or window starts on the map (the text still waits on its screen).
const TAB = 'network-map-draft-here'
const here = () => { try { return sessionStorage.getItem(TAB) === '1' } catch { return false } }
/** The screen to reopen after a reload of the tab where the work was being done. */
export const draftScreen = () => (here() ? read()?.screen ?? null : null)
/** What a screen saved, or an empty object. Each screen checks the values it uses. */
export const loadDraft = (screen: DraftScreen): Record<string, unknown> => { const d = read(); return d?.screen === screen ? d.data : {} }
export function saveDraft(screen: DraftScreen, data: Record<string, unknown>) {
  try { localStorage.setItem(KEY, JSON.stringify({ screen, saved: Date.now(), data })); sessionStorage.setItem(TAB, '1') } catch { /* full storage: the work just isn't kept over a reload */ }
}
export function clearDraft() { try { localStorage.removeItem(KEY); sessionStorage.removeItem(TAB) } catch { /* nothing to clear */ } }
