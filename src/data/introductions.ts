import { localDay } from './day'
import { db } from './db'
import { answerPair } from './pairs'
import type { Introduction } from './types'

const same = (x: Introduction, a: number, b: number) => (x.a === a && x.b === b) || (x.a === b && x.b === a)
/** Still waiting: not sent, and nobody said no (a no ends it). */
const underWay = (x: Introduction) => !x.done && x.answerA !== 'no' && x.answerB !== 'no'

/** Starts introducing two people, or opens the introduction of them already under way. */
export async function startIntroduction(a: number, b: number, why: string, now = new Date()) {
  return db.transaction('rw', [db.introductions, db.people], async () => {
    const open = (await db.introductions.toArray()).find((x) => underWay(x) && same(x, a, b))
    if (open) return open.id
    if (!await db.people.get(a) || !await db.people.get(b)) throw new Error('gone')
    return db.introductions.add({ a, b, why, answerA: null, answerB: null, date: localDay(now), done: false } as Introduction)
  })
}

export async function getIntroduction(id: number) {
  const intro = await db.introductions.get(id)
  const [a, b] = intro ? await db.people.bulkGet([intro.a, intro.b]) : []
  return intro && a && b ? { intro, a, b } : null
}

/** What each of them said to "Would you like me to introduce you?"; null: not asked yet or no answer. */
export async function answerIntroduction(id: number, side: 'a' | 'b', answer: Introduction['answerA']) {
  await db.introductions.update(id, side === 'a' ? { answerA: answer } : { answerB: answer })
}

/** Both said yes and the introduction is sent: they now know each other. */
export async function finishIntroduction(id: number, now = new Date()) {
  const intro = await db.introductions.get(id)
  if (!intro || intro.answerA !== 'yes' || intro.answerB !== 'yes') return false
  await answerPair(intro.a, intro.b, 'yes', now)
  await db.introductions.update(id, { done: true })
  return true
}

/** Introductions under way that include this person, with the other person. */
export async function listIntroductions(personId: number) {
  const open = (await db.introductions.toArray()).filter((x) => underWay(x) && (x.a === personId || x.b === personId))
  const others = await db.people.bulkGet(open.map((x) => (x.a === personId ? x.b : x.a)))
  return open.flatMap((intro, i) => (others[i] ? [{ intro, other: others[i]! }] : []))
}
