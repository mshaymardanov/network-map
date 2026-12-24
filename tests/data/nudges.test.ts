import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { db, emptyData, getNudge, handleNudge, loadMap, pickIntroduction, pickReconnect, replaceAll, sampleData, type Person } from '../../src/data'

// Made-up people only.
const store = new Map<string, string>()
globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear(), key: () => null, length: 0 } as Storage
const now = new Date('2026-06-15T12:00:00')
const person = (id: number, lastContact: string, more: Partial<Person> = {}): Person => ({ id, name: `Pat Test${id}`, circle: 'Alpha', relationshipType: 'work', contactFrequency: 'monthly', lastContact, tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more })
beforeEach(async () => { store.clear(); await replaceAll(emptyData()) })

test('the most overdue for their rhythm, someone with a reason first; not too soon, not unknown, not twice in 90 days', () => {
  const people = [
    person(1, '2026-06-01'), // monthly, 14 days: not late
    person(2, ''), // unknown
    person(3, '2026-01-01'), // monthly, very late, no reason
    person(4, '2026-03-01', { reach: ['Publishing'] }), // late with a reason
    person(5, '2024-06-01', { contactFrequency: 'rarely', need: 'A new flat' }),
  ]
  expect(pickReconnect(people, [], now)?.id).toBe(5)
  const shown = { id: 1, type: 'reconnect' as const, personIds: [5], reason: 'need', dateShown: '2026-04-01', actedOn: true }
  expect(pickReconnect(people, [shown], now)?.id).toBe(4)
  expect(pickReconnect(people, [{ ...shown, dateShown: '2026-03-01' }], now)?.id).toBe(5) // more than 90 days ago
  expect(pickReconnect(people.slice(0, 2), [], now)).toBeUndefined()
})

test('nothing in the first week; then one a week that stays until handled; "I got in touch" sets today', async () => {
  await db.people.bulkAdd([person(1, '2026-01-01', { introduce: ['The board'] }), person(2, '2025-12-01')])
  expect(await getNudge(now)).toBeNull() // first look: the week starts
  const week = new Date('2026-06-22T09:00:00')
  const first = (await getNudge(week))!
  expect(first.people[0].id).toBe(1); expect(first.reason).toBe('introduce')
  expect((await getNudge(new Date('2026-06-25T09:00:00')))!.nudge.id).toBe(first.nudge.id) // same one until handled
  await handleNudge(first.nudge.id, true, new Date('2026-06-25T09:00:00'))
  expect((await db.people.get(1))!.lastContact).toBe('2026-06-25')
  expect(await getNudge(new Date('2026-06-26T09:00:00'))).toBeNull() // handled: nothing more this week
  const next = (await getNudge(new Date('2026-06-30T09:00:00')))!
  expect(next.people[0].id).toBe(2)
  await handleNudge(next.nudge.id, false)
  expect((await db.people.get(2))!.lastContact).toBe('2025-12-01') // "Not this week" changes nothing else
  expect(await db.nudges.count()).toBe(2)
})

test('introductions: someone who knows about what the other works on; not people who know each other, out of touch, old needs or a pair from the last 90 days', () => {
  const lena = person(1, '2026-06-10', { need: 'Looking for a venue for a book launch', needDate: '2026-05-01' })
  const sana = person(2, '2026-05-01', { reach: ['Event venues'] })
  const far = person(3, '2025-01-01', { reach: ['Venues'] }) // out of touch
  const skilled = { ...person(4, '2026-06-01'), skills: ['Booking venues'] }
  expect(pickIntroduction([lena, sana], [], [], now)).toMatchObject({ people: [lena, sana], reason: 'helps', detail: ['Event venues'] })
  expect(pickIntroduction([lena, sana], [[1, 2]], [], now)).toBeUndefined() // they know each other
  expect(pickIntroduction([lena, far], [], [], now)).toBeUndefined()
  expect(pickIntroduction([lena, skilled], [], [], now)?.detail).toEqual(['Booking venues'])
  expect(pickIntroduction([{ ...lena, needDate: '2025-10-01' }, sana], [], [], now)).toBeUndefined() // the need is too old
  const shown = { id: 1, type: 'introduce' as const, personIds: [2, 1], reason: 'helps', dateShown: '2026-05-01', actedOn: true }
  expect(pickIntroduction([lena, sana], [], [shown], now)).toBeUndefined()
  const both = pickIntroduction([person(5, '2026-06-01', { reach: ['Publishing'] }), person(6, '2026-06-01', { reach: ['Book publishing'] })], [], [], now)
  expect(both).toMatchObject({ reason: 'field', detail: ['Publishing'] })
})

test('reconnecting and introducing take turns; "I introduced them" means they know each other', async () => {
  await replaceAll(sampleData(now))
  expect(await getNudge(now)).toBeNull()
  const first = (await getNudge(new Date('2026-06-22T09:00:00')))!
  expect(first.nudge.type).toBe('reconnect')
  await handleNudge(first.nudge.id, false)
  const next = (await getNudge(new Date('2026-06-29T09:00:00')))!
  expect(next.nudge.type).toBe('introduce')
  expect(next.people.map((p) => p.name)).toEqual(['Lena Berg', 'Sana Pohl'])
  expect(next.detail).toEqual(['Event venues'])
  expect((await getNudge(new Date('2026-06-30T09:00:00')))!.detail).toEqual(['Event venues']) // the same card all week
  await handleNudge(next.nudge.id, true)
  const { links } = await loadMap()
  expect(links.some(([a, b]) => [a, b].sort().join() === next.people.map((p) => p.id).sort().join())).toBe(true)
  expect((await getNudge(new Date('2026-07-06T09:00:00')))!.nudge.type).toBe('reconnect')
})
