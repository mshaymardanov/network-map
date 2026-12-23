import { db } from './db'
import { localDay } from './day'
import { getSettings, saveSettings } from './settings'
import type { Nudge, Person } from './types'

const DAY = 24 * 60 * 60 * 1000
/** How long a gap is still usual for each "how often". */
const usual: Record<Person['contactFrequency'], number> = { weekly: 14, monthly: 60, yearly: 240, rarely: 365 }
export type NudgeReason = 'need' | 'reach' | 'introduce' | 'time'

const filled = (tags?: string[]) => !!tags?.some((t) => t.trim())
const reasonOf = (p: Person): NudgeReason => p.need?.trim() ? 'need' : filled(p.reach) ? 'reach' : filled(p.introduce) ? 'introduce' : 'time'
const ago = (day: string, now: Date) => (Date.parse(localDay(now)) - Date.parse(day)) / DAY

/** Who to suggest: the person most overdue for their usual rhythm, someone with a concrete reason first. Nobody twice within 90 days. */
export function pickReconnect(people: Person[], nudges: Nudge[], now = new Date()): Person | undefined {
  const recent = new Set(nudges.filter((n) => ago(n.dateShown, now) < 90).flatMap((n) => n.personIds))
  const late = people.filter((p) => p.lastContact && !recent.has(p.id) && ago(p.lastContact, now) > usual[p.contactFrequency])
  const score = (p: Person) => ago(p.lastContact, now) / usual[p.contactFrequency] + (reasonOf(p) === 'time' ? 0 : 10)
  return late.sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name))[0]
}

/** This week's nudge: the one already shown this week if not handled yet, otherwise a new one if a week has passed. */
export async function getNudge(now = new Date()): Promise<{ nudge: Nudge; person: Person; reason: NudgeReason } | null> {
  const from = getSettings().nudgeFrom
  if (!from) saveSettings({ nudgeFrom: localDay(new Date(now.getTime() + 7 * DAY)) }) // nobody is nudged in their first week
  if (!from || localDay(now) < from) return null
  return db.transaction('rw', [db.nudges, db.people], async () => {
    const nudges = (await db.nudges.toArray()).filter((n) => n.type === 'reconnect' && /^\d{4}-\d\d-\d\d$/.test(n.dateShown)) // a broken date from a hand-edited backup is ignored
    const last = nudges.sort((a, b) => b.dateShown.localeCompare(a.dateShown))[0]
    if (last && ago(last.dateShown, now) < 7) {
      const person = !last.actedOn && await db.people.get(last.personIds[0])
      return person ? { nudge: last, person, reason: reasonOf(person) } : null
    }
    const person = pickReconnect(await db.people.toArray(), nudges, now)
    if (!person) return null
    const nudge: Omit<Nudge, 'id'> = { type: 'reconnect', personIds: [person.id], reason: reasonOf(person), dateShown: localDay(now), actedOn: false }
    const id = await db.nudges.add(nudge as Nudge)
    return { nudge: { ...nudge, id }, person, reason: reasonOf(person) }
  })
}

/** "I got in touch" (today becomes their last contact) or "Not this week". */
export async function handleNudge(id: number, gotInTouch: boolean, now = new Date()) {
  await db.transaction('rw', [db.nudges, db.people], async () => {
    const nudge = await db.nudges.get(id)
    if (!nudge) return
    await db.nudges.update(id, { actedOn: true })
    if (gotInTouch && nudge.personIds.length) await db.people.update(nudge.personIds[0], { lastContact: localDay(now) })
  })
}
