// What the user has already seen of the hints. Kept apart from the settings, and never in a backup.
const KEY = 'network-map-guide'
export const terms = ['strong', 'weak', 'dormant', 'secondDegree', 'bridge', 'referral', 'time', 'emotion', 'trust', 'help', 'influence'] as const
export type Term = (typeof terms)[number]
export const hintIds = ['addProject', 'check', 'task', 'ask', 'bridge', 'drag', 'knows', 'backup'] as const
export type HintId = (typeof hintIds)[number]
export const tryIds = ['bridge', 'task', 'profile'] as const // the sample network's checklist
export type TryId = (typeof tryIds)[number]
/** `hints`: shown once, or the feature was already used. */
export interface GuideState { hintsOff: boolean; hints: HintId[]; tried: TryId[]; checklistClosed: boolean }

let kept: GuideState | null = null // used when the browser will not store anything
const list = <T extends string>(v: unknown, allowed: readonly T[]) => Array.isArray(v) ? v.filter((x): x is T => allowed.includes(x)) : []

export function getGuide(): GuideState {
  if (kept) return kept
  let saved: Record<string, unknown> = {}
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {} } catch { /* damaged: start again */ }
  return { hintsOff: saved.hintsOff === true, hints: list(saved.hints, hintIds), tried: list(saved.tried, tryIds), checklistClosed: saved.checklistClosed === true }
}
export function saveGuide(change: Partial<GuideState>) {
  const next = { ...getGuide(), ...change }
  // Storage can be blocked or full. Then it is remembered until the app is closed.
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { kept = next }
}
/** A hint is done: shown once, or its feature was used, so it never shows. */
export function hintDone(id: HintId) { const g = getGuide(); if (!g.hints.includes(id)) saveGuide({ hints: [...g.hints, id] }) }
/** One of the sample network's three things to try was done. */
export function triedOut(id: TryId) { const g = getGuide(); if (!g.tried.includes(id)) saveGuide({ tried: [...g.tried, id] }) }
/** "Show all hints again". Leaves "Show hints" as it is. */
export const resetGuide = () => saveGuide({ hints: [], tried: [], checklistClosed: false })
