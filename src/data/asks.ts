import { localDay } from './day'
import { db } from './db'
import type { Match } from './tasks'
import type { Ask, Person, PersonSkill } from './types'

const daysAgo = (n: number, now: Date) => { const d = new Date(now); d.setDate(d.getDate() - n); return localDay(d) }
/** A week without news: time to check back. */
const isDue = (a: Ask, now: Date) => a.outcome === null && a.dateSent <= daysAgo(7, now)

/** `match` is missing when the person no longer has the skill. */
export const describeAsk = (ask: Ask, person: Person, need: { label: string; matches: Match[]; dormant: Match[] } | undefined, now: Date) =>
  ({ ask, person, skill: need?.label ?? '', due: isDue(ask, now), match: need && [...need.matches, ...need.dormant].find((m) => m.person.id === person.id) })
export type TaskAsk = ReturnType<typeof describeAsk>

/** Logs an ask as sent today. Copying again before there is an answer changes the same ask. */
export async function saveAsk({ taskId, personId, skillId, message, size = 'advice' }: Pick<Ask, 'taskId' | 'personId' | 'skillId' | 'message'> & Partial<Pick<Ask, 'size'>>) {
  return db.transaction('rw', [db.asks, db.tasks, db.people], async () => {
    // Either may have been deleted in another tab. An ask pointing at nothing would make backups unusable.
    const task = await db.tasks.get(taskId)
    if (!task?.skillIds.includes(skillId) || !await db.people.get(personId)) throw new Error('gone')
    const open = await db.asks.where({ taskId }).filter((a) => a.personId === personId && a.skillId === skillId && a.outcome === null).last()
    if (open) { await db.asks.update(open.id, { message, size, dateSent: localDay() }); return open.id }
    return db.asks.add({ taskId, personId, skillId, size, message, dateSent: localDay(), outcome: null, thanked: false, contactBefore: null, referralPersonId: null })
  })
}

/** An answer also means you were in touch, so "last in touch" moves up to the day of the ask. Taking the answer back undoes that. */
export async function updateAsk(id: number, part: Partial<Pick<Ask, 'outcome' | 'thanked'>>) {
  await db.transaction('rw', [db.asks, db.people], async () => {
    const ask = await db.asks.get(id)
    if (!ask) return
    await db.asks.update(id, { ...part, ...(part.outcome !== undefined && part.outcome !== 'helped' ? { thanked: false } : {}) })
    const person = await db.people.get(ask.personId)
    if (part.outcome === undefined || !person) return
    const answered = part.outcome === 'helped' || part.outcome === 'declined'
    if (answered && person.lastContact < ask.dateSent) {
      await db.asks.update(id, { contactBefore: person.lastContact })
      await db.people.update(person.id, { lastContact: ask.dateSent })
    } else if (!answered && ask.contactBefore !== null) {
      // Only when nobody has set another date since.
      if (person.lastContact === ask.dateSent) await db.people.update(person.id, { lastContact: ask.contactBefore })
      await db.asks.update(id, { contactBefore: null })
    }
  })
}
export const deleteAsk = (id: number) => db.asks.delete(id)

/** Asks without an answer after a week, oldest first. */
export async function listDueAsks(now = new Date()) {
  const due = (await db.asks.toArray()).filter((a) => isDue(a, now)).sort((a, b) => a.dateSent.localeCompare(b.dateSent) || a.id - b.id)
  const people = await db.people.bulkGet(due.map((a) => a.personId))
  return due.map((a, i) => ({ id: a.id, taskId: a.taskId, name: people[i]?.name ?? '' }))
}
export const countHelped = () => db.asks.filter((a) => a.outcome === 'helped').count()
export const setSkillLevel = (personId: number, skillId: number, level: PersonSkill['level']) =>
  db.personSkills.where({ personId }).filter((s) => s.skillId === skillId).modify({ level })

/** Everything asked of one person, newest first, with what it was for. For "Before you meet". */
export async function asksTo(personId: number) {
  return db.transaction('r', [db.asks, db.tasks, db.skills], async () => {
    const list = (await db.asks.where({ personId }).toArray()).sort((a, b) => b.dateSent.localeCompare(a.dateSent))
    return Promise.all(list.map(async (ask) => ({ ask, task: (await db.tasks.get(ask.taskId))?.description ?? '', skill: (await db.skills.get(ask.skillId))?.label ?? '' })))
  })
}
export type AskTo = Awaited<ReturnType<typeof asksTo>>[number]

/** One thing the user could bring, from recorded facts only: a thank-you that is owed, then what they are working on, then the latest project together. */
export function offerIdea(person: Pick<Person, 'need'>, asks: AskTo[], projects: { name: string }[]):
  { kind: 'thank'; skill: string } | { kind: 'need'; need: string } | { kind: 'project'; name: string } | { kind: 'ask' } {
  const owed = asks.find((a) => a.ask.outcome === 'helped' && !a.ask.thanked)
  if (owed) return { kind: 'thank', skill: owed.skill }
  if (person.need?.trim()) return { kind: 'need', need: person.need.trim() }
  if (projects[0]) return { kind: 'project', name: projects[0].name }
  return { kind: 'ask' }
}
