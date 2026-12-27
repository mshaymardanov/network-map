import { localDay } from './day'
import { db } from './db'
import { findBridges, isDormant, loadMap, type MapData } from './people'
import { pickPairs } from './pairs'
import { key } from './projects'
import type { PairAnswer, Person } from './types'

/**
 * One fact from what you recorded, worked out on the device:
 * - link: someone is the only recorded link between two circles;
 * - quiet: you have not been in touch with half or more of a circle for a year;
 * - introduce: two people with the same skill, in different circles, with no recorded link;
 * - ask: most circles have no recorded link to another, so a question ("Do they know each other?") helps more than a fact.
 */
export type Insight =
  | { kind: 'link'; key: string; person: Person; from: string; to: string; people: number[] }
  | { kind: 'quiet'; key: string; circle: string; quiet: number; of: number; people: number[] }
  | { kind: 'introduce'; key: string; a: Person; b: Person; skill: string; people: number[] }
  | { kind: 'ask'; key: string; unlinked: number; of: number; people: number[] }

const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`)

/** Every insight there is today, the most useful kind first within each kind. */
export function findInsights(map: MapData, skills: Map<number, string[]>, answers: Pick<PairAnswer, 'a' | 'b' | 'answer' | 'date'>[], now = new Date()): Insight[] {
  const { people, links } = map
  const byId = new Map(people.map((p) => [p.id, p]))
  const members = new Map<string, Person[]>()
  for (const p of people) if (key(p.circle)) members.set(key(p.circle), [...members.get(key(p.circle)) ?? [], p])
  const drawn = [...members.keys()].filter((c) => members.get(c)!.length >= 2)
  const nameOf = (c: string) => members.get(c)?.[0].circle ?? c
  const found: Insight[] = []

  // Too much unknown: most circles link to no other. Then ask, rather than state facts that may only be missing.
  const linkedCircles = new Set<string>()
  for (const [a, b] of links) {
    const ca = key(byId.get(a)?.circle ?? ''), cb = key(byId.get(b)?.circle ?? '')
    if (ca && cb && ca !== cb && drawn.includes(ca) && drawn.includes(cb)) { linkedCircles.add(ca); linkedCircles.add(cb) }
  }
  const unlinked = drawn.filter((c) => !linkedCircles.has(c)).length
  if (drawn.length >= 3 && unlinked * 2 >= drawn.length && pickPairs(map, answers, now, 1).length) found.push({ kind: 'ask', key: `ask-${unlinked}-${drawn.length}`, unlinked, of: drawn.length, people: [] })

  findBridges(map).forEach((to, id) => {
    const p = byId.get(id)!
    for (const c of to) {
      const there = links.filter(([a, b]) => a === id || b === id).map(([a, b]) => (a === id ? b : a)).filter((o) => key(byId.get(o)?.circle ?? '') === c)
      found.push({ kind: 'link', key: `link-${id}-${c}`, person: p, from: p.circle, to: nameOf(c), people: [id, ...there] })
    }
  })

  for (const c of drawn) {
    const all = members.get(c)!
    const quiet = all.filter((p) => isDormant(p, now))
    if (all.length >= 4 && quiet.length * 2 >= all.length) found.push({ kind: 'quiet', key: `quiet-${c}-${quiet.length}`, circle: nameOf(c), quiet: quiet.length, of: all.length, people: quiet.map((p) => p.id) })
  }

  const known = new Set(links.map(([a, b]) => pairKey(a, b)))
  answers.filter((x) => x.answer === 'no').forEach((x) => known.add(pairKey(x.a, x.b)))
  const bySkill = new Map<string, Person[]>()
  for (const p of people) if (!isDormant(p, now)) for (const s of skills.get(p.id) ?? []) if (s.trim()) bySkill.set(s, [...bySkill.get(s) ?? [], p])
  for (const [skill, list] of [...bySkill].sort((x, y) => x[0].localeCompare(y[0]))) {
    const pair = list.flatMap((a, i) => list.slice(i + 1).map((b) => [a, b] as const)).find(([a, b]) => key(a.circle) !== key(b.circle) && !known.has(pairKey(a.id, b.id)))
    if (pair) found.push({ kind: 'introduce', key: `intro-${pairKey(pair[0].id, pair[1].id)}`, a: pair[0], b: pair[1], skill, people: [pair[0].id, pair[1].id] })
  }
  return found
}

// Which insight was shown, and whether it was put away. Kept on this device only, never in a backup.
const STATE = 'network-map-insight'
interface Shown { day: string; key: string; kind: string; closed: boolean; seen: string[] }
let kept: Shown | null = null
function shown(): Shown {
  if (kept) return kept
  try {
    const s = JSON.parse(localStorage.getItem(STATE) ?? '{}') ?? {}
    return { day: typeof s.day === 'string' ? s.day : '', key: typeof s.key === 'string' ? s.key : '', kind: typeof s.kind === 'string' ? s.kind : '', closed: s.closed === true, seen: Array.isArray(s.seen) ? s.seen.filter((x: unknown) => typeof x === 'string').slice(-40) : [] }
  } catch { return { day: '', key: '', kind: '', closed: false, seen: [] } }
}
function remember(s: Shown) { try { localStorage.setItem(STATE, JSON.stringify(s)) } catch { kept = s } }

/** Today's insight: the same one all day, a new one at most once a day, a kind other than yesterday's when there is one, and not one seen lately. */
export function chooseInsight(all: Insight[], now = new Date()): Insight | null {
  const s = shown(), today = localDay(now)
  if (s.day === today) return s.closed ? null : all.find((i) => i.key === s.key) ?? null
  let fresh = all.filter((i) => !s.seen.includes(i.key))
  if (!fresh.length && all.length) { s.seen = []; fresh = all } // seen them all: start again
  const pick = fresh.find((i) => i.kind !== s.kind) ?? fresh[0]
  if (!pick) return null
  remember({ day: today, key: pick.key, kind: pick.kind, closed: false, seen: [...s.seen, pick.key] })
  return pick
}
/** ✕ on the line: no insight until tomorrow. */
export function closeInsight(now = new Date()) { remember({ ...shown(), day: localDay(now), closed: true }) }

export async function getInsight(now = new Date()) {
  const [map, answers, personSkills, skills] = await Promise.all([loadMap(), db.pairAnswers.toArray(), db.personSkills.toArray(), db.skills.toArray()])
  const label = new Map(skills.map((s) => [s.id, s.label])), held = new Map<number, string[]>()
  for (const s of personSkills) held.set(s.personId, [...held.get(s.personId) ?? [], label.get(s.skillId) ?? ''])
  return chooseInsight(findInsights(map, held, answers, now), now)
}
