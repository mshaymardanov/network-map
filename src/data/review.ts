import { localDay } from './day'
import { db } from './db'
import { isDormant } from './people'
import { getSettings, saveSettings } from './settings'
import type { Person } from './types'

const daysAgo = (n: number, now: Date) => { const d = new Date(now); d.setDate(d.getDate() - n); return localDay(d) }
/** At most this many in one go: about five minutes. */
export const REVIEW_SIZE = 10

/** Stage 3.4: people who may be out of date: no recorded contact for a year or more (or none at all), or a "working on" note older than six months.
 * Oldest first, unknown dates first of all. */
export function reviewList(people: Person[], now = new Date(), most = REVIEW_SIZE) {
  const old = daysAgo(182, now)
  const stale = (p: Person) => isDormant(p, now) || !p.lastContact || (!!p.need?.trim() && !!p.needDate && p.needDate <= old)
  return people.filter(stale).sort((a, b) => (a.lastContact || '0').localeCompare(b.lastContact || '0')).slice(0, most)
}

/** Every three months. The first time the app looks, the clock starts; "Later" waits a week. */
export function reviewIsDue(people: Person[], now = new Date()) {
  const { lastReview, reviewLater } = getSettings()
  if (!lastReview) { saveSettings({ lastReview: localDay(now) }); return false }
  return lastReview <= daysAgo(91, now) && !(reviewLater && reviewLater > daysAgo(7, now)) && reviewList(people, now).length > 0
}
export const reviewLater = (now = new Date()) => saveSettings({ reviewLater: localDay(now) })
/** Starting a review counts as having done one: the next comes in three months. */
export const reviewStarted = (now = new Date()) => saveSettings({ lastReview: localDay(now), reviewLater: '' })

export async function stillInTouch(id: number, now = new Date()) { await db.people.update(id, { lastContact: localDay(now) }) }
