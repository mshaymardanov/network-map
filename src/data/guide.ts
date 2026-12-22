// What the user has already seen of the guide and the explanations. Kept apart from the settings, and never in a backup.
const KEY = 'network-map-guide'
export const terms = ['strong', 'weak', 'dormant', 'secondDegree', 'bridge', 'referral', 'time', 'emotion', 'trust', 'help', 'influence'] as const
export type Term = (typeof terms)[number]
export interface GuideState { skipped: boolean; steps: number[]; terms: Term[] }

let kept: GuideState | null = null // used when the browser will not store anything

export function getGuide(): GuideState {
  if (kept) return kept
  let saved: Partial<GuideState> = {}
  try { saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {} } catch { /* damaged: start again */ }
  return { skipped: saved.skipped === true, steps: Array.isArray(saved.steps) ? saved.steps : [], terms: Array.isArray(saved.terms) ? saved.terms : [] }
}
export function saveGuide(change: Partial<GuideState>) {
  const next = { ...getGuide(), ...change }
  // Storage can be blocked or full. Then it is remembered until the app is closed.
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { kept = next }
}
