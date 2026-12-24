import { db } from './db'
import { localDay } from './day'
import { isDormant, loadMap } from './people'
import { getSettings, saveSettings } from './settings'
import { words } from './tasks'
import type { Nudge, Person } from './types'

const DAY = 24 * 60 * 60 * 1000
/** How long a gap is still usual for each "how often". */
const usual: Record<Person['contactFrequency'], number> = { weekly: 14, monthly: 60, yearly: 240, rarely: 365 }
export type NudgeReason = 'need' | 'reach' | 'introduce' | 'time' | 'helps' | 'field'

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

/** Two people you are in touch with who do not know each other: one works on something the other knows about, or both know people in the same field. No pair twice within 90 days. */
export function pickIntroduction(people: (Person & { skills?: string[] })[], links: [number, number][], nudges: Nudge[], now = new Date()) {
  const pair = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`)
  const known = new Set(links.map(([a, b]) => pair(a, b)))
  nudges.filter((n) => n.type === 'introduce' && ago(n.dateShown, now) < 90 && n.personIds.length === 2).forEach((n) => known.add(pair(n.personIds[0], n.personIds[1])))
  const near = people.filter((p) => p.lastContact && !isDormant(p, now))
  // Each person's words worked out once, not for every pair (300 people make 90,000 pairs).
  const tagged = (tags: string[]) => tags.filter((t) => t.trim()).map((t) => [t, words(t)] as const)
  const info = new Map(near.map((p) => [p.id, {
    need: p.need?.trim() && p.needDate && ago(p.needDate, now) <= 182 ? new Set(words(p.need)) : undefined, // an old "working on" may be out of date
    knows: tagged([...p.skills ?? [], ...p.reach ?? [], ...p.introduce ?? []]), reach: tagged(p.reach ?? []),
  }]))
  const matching = (tags: (readonly [string, string[]])[], want: Set<string>) => tags.filter(([, ws]) => ws.some((w) => want.has(w))).map(([t]) => t)
  let best: { people: [Person, Person]; reason: NudgeReason; detail: string[] } | undefined
  for (const a of near) for (const b of near) {
    if (a.id === b.id || known.has(pair(a.id, b.id))) continue
    const A = info.get(a.id)!, B = info.get(b.id)!
    const helps = A.need ? matching(B.knows, A.need) : []
    if (helps.length) { if (!best || best.reason !== 'helps' || helps.length > best.detail.length) best = { people: [a, b], reason: 'helps', detail: helps } }
    else if (a.id < b.id && !best && A.reach.length && B.reach.length) {
      const theirs = new Set(B.reach.flatMap(([, ws]) => ws))
      const field = matching(A.reach, theirs)
      if (field.length) best = { people: [a, b], reason: 'field', detail: field }
    }
  }
  return best
}

type Found = { nudge: Nudge; people: Person[]; reason: NudgeReason; detail: string[] }
const dated = (n: Nudge) => /^\d{4}-\d\d-\d\d$/.test(n.dateShown) // a broken date from a hand-edited backup is ignored

/** This week's card: the one already shown this week if not handled yet, otherwise a new one once a week has passed. Reconnecting and introducing take turns. */
export async function getNudge(now = new Date()): Promise<Found | null> {
  const from = getSettings().nudgeFrom
  if (!from) saveSettings({ nudgeFrom: localDay(new Date(now.getTime() + 7 * DAY)) }) // nobody is nudged in their first week
  if (!from || localDay(now) < from) return null
  return db.transaction('rw', [db.nudges, db.people, db.connections, db.projectMembers, db.skills, db.personSkills], async () => {
    const nudges = (await db.nudges.toArray()).filter(dated)
    const last = nudges.sort((a, b) => b.dateShown.localeCompare(a.dateShown))[0]
    const { people, links } = await loadMap()
    const label = new Map((await db.skills.toArray()).map((s) => [s.id, s.label])), skills = new Map<number, string[]>()
    for (const l of await db.personSkills.toArray()) skills.set(l.personId, [...skills.get(l.personId) ?? [], label.get(l.skillId) ?? ''])
    const byId = new Map(people.map((p) => [p.id, { ...p, skills: skills.get(p.id) }]))
    if (last && ago(last.dateShown, now) < 7) {
      const who = last.personIds.map((id) => byId.get(id))
      if (last.actedOn || who.length !== (last.type === 'reconnect' ? 1 : 2) || who.some((p) => !p)) return null // a hand-edited backup can hold any number
      if (last.type === 'reconnect') return { nudge: last, people: [who[0]!], reason: reasonOf(who[0]!), detail: [] }
      const found = pickIntroduction(who as Person[], [], [], now)
      return found ? { nudge: last, ...found } : null // the reason was edited away this week
    }
    const reconnect = () => { const p = pickReconnect(people, nudges.filter((n) => n.type === 'reconnect'), now); return p && { type: 'reconnect' as const, people: [p], reason: reasonOf(p), detail: [] } }
    const introduce = () => { const f = pickIntroduction([...byId.values()], links, nudges, now); return f && { type: 'introduce' as const, ...f } }
    const pick = last?.type === 'reconnect' ? introduce() ?? reconnect() : reconnect() ?? introduce()
    if (!pick) return null
    const nudge: Omit<Nudge, 'id'> = { type: pick.type, personIds: pick.people.map((p) => p.id), reason: pick.reason, dateShown: localDay(now), actedOn: false }
    const id = await db.nudges.add(nudge as Nudge)
    return { nudge: { ...nudge, id }, people: pick.people, reason: pick.reason, detail: pick.detail }
  })
}

/** Done ("I got in touch": today becomes their last contact; "I introduced them": they now know each other) or "Not this week". */
export async function handleNudge(id: number, done: boolean, now = new Date()) {
  await db.transaction('rw', [db.nudges, db.people, db.connections], async () => {
    const nudge = await db.nudges.get(id)
    if (!nudge) return
    await db.nudges.update(id, { actedOn: true })
    if (!done) return
    const [a, b] = nudge.personIds
    if (nudge.type === 'reconnect' && a !== undefined) await db.people.update(a, { lastContact: localDay(now) })
    const linked = async () => (await db.connections.filter((c) => (c.personA === a && c.personB === b) || (c.personA === b && c.personB === a)).count()) > 0
    if (nudge.type === 'introduce' && a !== undefined && b !== undefined && await db.people.get(a) && await db.people.get(b) && !await linked()) await db.connections.add({ personA: a, personB: b })
  })
}
