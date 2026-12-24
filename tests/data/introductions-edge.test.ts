import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { db, deletePerson, emptyData, getNudge, getPerson, handleNudge, loadMap, parseBackup, pickIntroduction, replaceAll, saveSettings, type AllData, type Person } from '../../src/data'

// Milestone 18 edge cases: introduction suggestions. Made-up people only.
process.env.TZ = 'Europe/Helsinki'
const store = new Map<string, string>()
globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear(), key: () => null, length: 0 } as Storage
const person = (id: number, lastContact: string, more: Partial<Person> = {}): Person => ({ id, name: `Pat Intro${id}`, circle: 'Alpha', relationshipType: 'work', contactFrequency: 'monthly', lastContact, tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more })
const at = (s: string) => new Date(s)
// Nobody overdue (monthly, seen 10 days ago), so the week's card can only be an introduction.
const lena = person(1, '2026-06-05', { need: 'Looking for a venue for a poetry evening', needDate: '2026-06-01' })
const sana = person(2, '2026-06-05', { reach: ['Event venues'] })
beforeEach(async () => { store.clear(); await replaceAll(emptyData()); saveSettings({ nudgeFrom: '2026-01-01' }) })
afterEach(() => vi.restoreAllMocks())

test('one of the pair deleted mid-week: the card goes, no new card that week', async () => {
  await db.people.bulkAdd([lena, sana, person(3, '2026-06-05', { reach: ['Venue hire'] })])
  const first = (await getNudge(at('2026-06-15T12:00')))!
  expect(first.nudge.type).toBe('introduce')
  await deletePerson(first.people[1].id)
  expect(await getNudge(at('2026-06-16T12:00'))).toBeNull()
  expect(await db.nudges.count()).toBe(1)
})

test('both of the pair deleted mid-week: no card, no crash, the next week works', async () => {
  await db.people.bulkAdd([lena, sana, person(3, '2026-06-05', { need: 'Looking for sailing lessons', needDate: '2026-06-01' }), person(4, '2026-06-05', { reach: ['Sailing clubs'] })])
  const first = (await getNudge(at('2026-06-15T12:00')))!
  for (const p of first.people) await deletePerson(p.id)
  expect(await getNudge(at('2026-06-16T12:00'))).toBeNull()
  await expect(handleNudge(first.nudge.id, true)).resolves.toBeUndefined()
  expect(await db.connections.count()).toBe(0)
  const next = (await getNudge(at('2026-06-22T12:00')))!
  expect(next.people.map((p) => p.id).sort()).toEqual([3, 4])
})

test('a pair that matches both ways gives one card, not two', async () => {
  const a = person(1, '2026-06-05', { need: 'Need help with garden design', needDate: '2026-06-01', reach: ['Bakery owners'] })
  const b = person(2, '2026-06-05', { need: 'Opening a small bakery', needDate: '2026-06-01', reach: ['Garden centres'] })
  expect(pickIntroduction([a, b], [], [], at('2026-06-15T12:00'))?.reason).toBe('helps')
  await db.people.bulkAdd([a, b])
  const first = (await getNudge(at('2026-06-15T12:00')))!
  expect((await getNudge(at('2026-06-15T12:01')))!.nudge.id).toBe(first.nudge.id)
  await handleNudge(first.nudge.id, false)
  expect(await getNudge(at('2026-06-22T12:00'))).toBeNull() // the same pair the other way round is not suggested again
  expect((await getNudge(at('2026-08-10T12:00')))?.nudge.type).not.toBe('introduce') // nor within 90 days (a reconnect card may come)
  expect((await db.nudges.toArray()).filter((n) => n.type === 'introduce')).toHaveLength(1)
})

test('the same person in reconnect one week and an introduction the next (documents current behaviour)', async () => {
  // Pat 1 is overdue (monthly, 80 days) and is working on something Pat 2 knows about.
  await db.people.bulkAdd([person(1, '2026-03-27', { need: 'Looking for a venue', needDate: '2026-06-01' }), sana])
  const week1 = (await getNudge(at('2026-06-15T12:00')))!
  expect([week1.nudge.type, week1.people[0].id]).toEqual(['reconnect', 1])
  await handleNudge(week1.nudge.id, false)
  const week2 = (await getNudge(at('2026-06-22T12:00')))!
  expect(week2.nudge.type).toBe('introduce')
  expect(week2.people.map((p) => p.id)).toContain(1) // the reconnect 90-day rule does not cover introductions
})

const backup = (personIds: number[]) => {
  const data: AllData = emptyData()
  data.people.push(lena, sana, person(3, '2026-06-05', { reach: ['Venue hire'] }))
  data.nudges.push({ id: 7, type: 'introduce', personIds, reason: 'helps', dateShown: '2026-06-14', actedOn: false })
  return JSON.stringify({ app: 'network-map', version: 1, data })
}

// Bug: an introduce nudge with one person passes the backup check (src/data/backup.ts:38) and getNudge returns it with one person (src/data/nudges.ts:58-61); Home.tsx:186 then reads b.name of undefined.
test('a restored introduction with one person is refused or not shown', async () => {
  let ok = true
  try { await replaceAll(parseBackup(backup([1]))) } catch { ok = false }
  if (ok) { const n = await getNudge(at('2026-06-16T12:00')); expect(n === null || n.people.length === 2).toBe(true) }
})

// Bug: same path; three people are shown as the first two, while handleNudge links people 1 and 2 only.
test('a restored introduction with three people is refused or not shown', async () => {
  let ok = true
  try { await replaceAll(parseBackup(backup([1, 2, 3]))) } catch { ok = false }
  if (ok) { const n = await getNudge(at('2026-06-16T12:00')); expect(n === null || n.people.length === 2).toBe(true) }
})

// Bug: if what made the match is edited away mid-week, getNudge falls back to reason 'helps' with detail [] (src/data/nudges.ts:60), so the card reads "Pat Intro2 knows about ." (src/ui/strings.ts helps).
test('the match edited away mid-week: the card never says "knows about ."', async () => {
  await db.people.bulkAdd([lena, sana])
  const first = (await getNudge(at('2026-06-15T12:00')))!
  expect(first.detail).toEqual(['Event venues'])
  await db.people.update(2, { reach: [] })
  const again = await getNudge(at('2026-06-16T12:00'))
  expect(again === null || again.detail.length > 0 || again.reason !== 'helps').toBe(true)
})

test('"I introduced them" while saving fails: nothing half-saved, the card stays', async () => {
  await db.people.bulkAdd([lena, sana])
  const first = (await getNudge(at('2026-06-15T12:00')))!
  vi.spyOn(db.connections, 'add').mockRejectedValueOnce(new Error('disk full'))
  await expect(handleNudge(first.nudge.id, true)).rejects.toThrow()
  expect((await db.nudges.get(first.nudge.id))!.actedOn).toBe(false)
  expect(await db.connections.count()).toBe(0)
  expect((await getNudge(at('2026-06-16T12:00')))?.nudge.id).toBe(first.nudge.id)
})

test('"I introduced them": the link shows on the map and in "knows"; linking them by hand mid-week first does not double it', async () => {
  await db.people.bulkAdd([lena, sana])
  const first = (await getNudge(at('2026-06-15T12:00')))!
  await handleNudge(first.nudge.id, true)
  expect((await loadMap()).links).toHaveLength(1)
  expect((await getPerson(1))!.knows).toEqual([2])
  await replaceAll(emptyData()); saveSettings({ nudgeFrom: '2026-01-01' })
  await db.people.bulkAdd([lena, sana])
  const n = (await getNudge(at('2026-06-15T12:00')))!
  await db.connections.add({ personA: 2, personB: 1 } as never) // the user linked them on their page this week
  await handleNudge(n.nudge.id, true)
  expect((await loadMap()).links).toHaveLength(1)
  expect((await getPerson(1))!.knows).toEqual([2])
})

// Minor bug: handleNudge adds a connection without checking for an existing one (src/data/nudges.ts:77). loadMap dedupes, but getPerson's byHand list (src/data/people.ts:73) gets the person twice.
test('"I introduced them" after linking them by hand that week adds no second row', async () => {
  await db.people.bulkAdd([lena, sana])
  const n = (await getNudge(at('2026-06-15T12:00')))!
  await db.connections.add({ personA: 2, personB: 1 } as never)
  await handleNudge(n.nudge.id, true)
  expect(await db.connections.count()).toBe(1)
})

test('getNudge with 300 people stays well under 200 ms', async () => {
  const fields = ['Bakeries', 'Sailing', 'Libraries', 'Theatre', 'Cycling', 'Pottery', 'Radio', 'Chess', 'Choirs', 'Gardens']
  const people = Array.from({ length: 300 }, (_, i) => person(i + 1, '2026-06-05', {
    need: `Looking into ${fields[i % 10].toLowerCase()} and something about planning number${i}`, needDate: '2026-06-01',
    reach: [`Local ${fields[(i * 7) % 10]} people ${i}`, `Group${i} members`], introduce: [`Friends from club${i}`],
  }))
  // No match anywhere is the slowest case: every pair is checked.
  const slow = people.map((p, i) => ({ ...p, need: `Working on plan${i}`, reach: [`Area${i}`], introduce: [] }))
  const best = (f: () => unknown) => Math.min(...[0, 1, 2].map(() => { const t = performance.now(); f(); return performance.now() - t })) // least of 3: less noise from other work on the machine
  const pure = best(() => pickIntroduction(slow, [], [], at('2026-06-15T12:00')))
  const matched = best(() => pickIntroduction(people, [], [], at('2026-06-15T12:00')))
  await db.people.bulkAdd(people)
  const skills = await db.skills.bulkAdd(fields.map((label) => ({ label, category: 'other' }) as never), { allKeys: true })
  await db.personSkills.bulkAdd(people.map((p, i) => ({ personId: p.id, skillId: skills[i % 10] as number, level: 'can' }) as never))
  const t = performance.now()
  const n = await getNudge(at('2026-06-15T12:00'))
  const whole = performance.now() - t
  console.log(`pickIntroduction 300 people, no match: ${pure.toFixed(1)} ms; with needs on everyone: ${matched.toFixed(1)} ms; getNudge 300 people: ${whole.toFixed(1)} ms`)
  expect(n?.nudge.type).toBe('introduce')
  expect(pure).toBeLessThan(200)
  expect(matched).toBeLessThan(200)
  expect(whole).toBeLessThan(200)
})
