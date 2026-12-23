import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { db, emptyData, getNudge, handleNudge, pickReconnect, replaceAll, type Person } from '../../src/data'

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
  expect(first.person.id).toBe(1); expect(first.reason).toBe('introduce')
  expect((await getNudge(new Date('2026-06-25T09:00:00')))!.nudge.id).toBe(first.nudge.id) // same one until handled
  await handleNudge(first.nudge.id, true, new Date('2026-06-25T09:00:00'))
  expect((await db.people.get(1))!.lastContact).toBe('2026-06-25')
  expect(await getNudge(new Date('2026-06-26T09:00:00'))).toBeNull() // handled: nothing more this week
  const next = (await getNudge(new Date('2026-06-30T09:00:00')))!
  expect(next.person.id).toBe(2)
  await handleNudge(next.nudge.id, false)
  expect((await db.people.get(2))!.lastContact).toBe('2025-12-01') // "Not this week" changes nothing else
  expect(await db.nudges.count()).toBe(2)
})
