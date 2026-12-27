import { localDay } from './day'
import { db } from './db'
import { circlesOf, isDormant, loadMap, type MapData } from './people'
import { key } from './projects'
import type { PairAnswer, Person } from './types'

const DAY = 864e5
const UNSURE_DAYS = 90 // "Not sure" is asked again after this long; "No" is not asked again
const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`)

/** A question for the map: do these two know each other? `circles` are their home circles, which nothing you recorded links yet. */
export interface PairQuestion { a: Person; b: Person; circles: [string, string] }

/**
 * Up to `most` pairs worth asking about: one person from each of two drawn circles that no link joins yet, so a yes makes a
 * new bridge. Circles linked to nothing come first. Within two circles, the pair most likely to know each other: a circle in
 * common, then strong ties. Never someone you have not seen for a year, a pair you said no to, or one you were unsure of lately.
 */
export function pickPairs({ people, links }: MapData, answers: Pick<PairAnswer, 'a' | 'b' | 'answer' | 'date'>[], now = new Date(), most = 5): PairQuestion[] {
  const home = (p: Person) => key(p.circle)
  const size = new Map<string, number>()
  people.forEach((p) => size.set(home(p), (size.get(home(p)) ?? 0) + 1))
  const drawn = (c: string) => !!c && size.get(c)! >= 2
  const byId = new Map(people.map((p) => [p.id, p]))
  const joined = new Set<string>(), linksOf = new Map<string, number>(), linked = new Set(links.map(([a, b]) => pairKey(a, b)))
  for (const [a, b] of links) {
    const pa = byId.get(a), pb = byId.get(b)
    if (!pa || !pb) continue // a link to someone no longer there
    const ca = home(pa), cb = home(pb)
    if (ca === cb || !drawn(ca) || !drawn(cb)) continue
    joined.add(JSON.stringify([ca, cb].sort()))
    linksOf.set(ca, (linksOf.get(ca) ?? 0) + 1); linksOf.set(cb, (linksOf.get(cb) ?? 0) + 1)
  }
  const recent = new Set(answers.filter((x) => x.answer === 'no' || now.getTime() - new Date(`${x.date}T00:00`).getTime() < UNSURE_DAYS * DAY).map((x) => pairKey(x.a, x.b)))
  const circles = [...size.keys()].filter(drawn).sort((x, y) => (linksOf.get(x) ?? 0) - (linksOf.get(y) ?? 0) || size.get(y)! - size.get(x)! || x.localeCompare(y))
  const awake = new Map<string, Person[]>() // by home circle, so 300 people stay quick
  for (const p of people) if (!isDormant(p, now)) awake.set(home(p), [...awake.get(home(p)) ?? [], p])
  const score = (p: Person, q: Person) => (circlesOf(p).some((c) => circlesOf(q).includes(c)) ? 4 : 0) + (p.tie === 'strong' ? 1 : 0) + (q.tie === 'strong' ? 1 : 0)
  const used = new Set<number>(), found: PairQuestion[] = []
  for (const [i, x] of circles.entries()) for (const y of circles.slice(i + 1)) {
    if (found.length >= most) return found
    if (joined.has(JSON.stringify([x, y].sort()))) continue
    let best: [Person, Person] | undefined, top = -1
    for (const p of awake.get(x) ?? []) if (!used.has(p.id)) for (const q of awake.get(y) ?? []) {
      if (used.has(q.id) || linked.has(pairKey(p.id, q.id)) || recent.has(pairKey(p.id, q.id))) continue
      const s = score(p, q)
      if (s > top) { top = s; best = [p, q] }
    }
    if (!best) continue
    best.forEach((p) => used.add(p.id))
    found.push({ a: best[0], b: best[1], circles: [best[0].circle, best[1].circle] })
  }
  return found
}

export async function listPairQuestions(now = new Date(), most = 5) {
  const [map, answers] = await Promise.all([loadMap(), db.pairAnswers.toArray()])
  return pickPairs(map, answers, now, most)
}

/** Yes: they know each other, a link like one added by hand. No: remembered, never asked again. Not sure: still unknown, asked again later. */
export async function answerPair(a: number, b: number, answer: 'yes' | 'no' | 'unsure', now = new Date()) {
  await db.transaction('rw', [db.pairAnswers, db.connections, db.people], async () => {
    await db.pairAnswers.filter((x) => pairKey(x.a, x.b) === pairKey(a, b)).delete()
    if (!await db.people.get(a) || !await db.people.get(b)) return // deleted in another tab
    if (answer !== 'yes') { await db.pairAnswers.add({ a, b, answer, date: localDay(now) } as PairAnswer); return }
    const has = await db.connections.filter((c) => pairKey(c.personA, c.personB) === pairKey(a, b)).count()
    if (!has) await db.connections.add({ personA: a, personB: b } as never)
  })
}
