import 'fake-indexeddb/auto'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { db, deletePerson, emptyData, getNudge, handleNudge, parseBackup, pickReconnect, replaceAll, saveSettings, type AllData, type Person } from '../../src/data'

// Milestone 17 edge cases. Made-up people only.
process.env.TZ = 'Europe/Helsinki'
const store = new Map<string, string>()
globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k), clear: () => store.clear(), key: () => null, length: 0 } as Storage
const person = (id: number, lastContact: string, more: Partial<Person> = {}): Person => ({ id, name: `Pat Edge${id}`, circle: 'Alpha', relationshipType: 'work', contactFrequency: 'monthly', lastContact, tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more })
const at = (s: string) => new Date(s) // local Helsinki time
beforeEach(async () => { store.clear(); await replaceAll(emptyData()); saveSettings({ nudgeFrom: '2026-01-01' }) })
afterEach(() => vi.restoreAllMocks())

// Known bug: deletePerson removes the nudge, so getNudge treats the week as free (src/data/people.ts:137, src/data/nudges.ts:30). Flip to test() when fixed.
test('the nudged person is deleted mid-week: no other nudge until the week is over', async () => {
  await db.people.bulkAdd([person(1, '2025-01-01'), person(2, '2025-02-01')])
  const first = (await getNudge(at('2026-06-15T12:00')))!
  expect(first.people[0].id).toBe(1)
  await deletePerson(1)
  expect(await getNudge(at('2026-06-16T12:00'))).toBeNull() // one a week, even if the person is gone
  expect((await getNudge(at('2026-06-22T12:00')))?.people[0].id).toBe(2)
})

test('handling a nudge whose person was deleted does not throw', async () => {
  await db.people.bulkAdd([person(1, '2025-01-01')])
  const first = (await getNudge(at('2026-06-15T12:00')))!
  await deletePerson(1)
  await expect(handleNudge(first.nudge.id, true)).resolves.toBeUndefined()
})

const backup = (change: (d: AllData) => void) => {
  const data = emptyData()
  data.people.push(person(1, '2025-01-01'), person(2, '2025-03-01'))
  change(data)
  return JSON.stringify({ app: 'network-map', version: 1, data })
}

test('a restored backup keeps an unhandled nudge from this week; one pointing at a missing person is refused', async () => {
  await replaceAll(parseBackup(backup((d) => d.nudges.push({ id: 7, type: 'reconnect', personIds: [2], reason: 'time', dateShown: '2026-06-14', actedOn: false }))))
  const n = (await getNudge(at('2026-06-16T12:00')))!
  expect([n.nudge.id, n.people[0].id]).toEqual([7, 2])
  expect(() => parseBackup(backup((d) => d.nudges.push({ id: 7, type: 'reconnect', personIds: [99], reason: 'time', dateShown: '2026-06-14', actedOn: false })))).toThrow('damaged')
})

// Known bug: dateShown is only checked as a string (src/data/backup.ts:38); 'not a day' sorts last and ago() is NaN (src/data/nudges.ts:30-31). Flip to test() when fixed.
test('a restored nudge with a broken date does not make a new nudge every time the app opens', async () => {
  await replaceAll(parseBackup(backup((d) => d.nudges.push({ id: 7, type: 'reconnect', personIds: [2], reason: 'time', dateShown: 'not a day', actedOn: true }))))
  await getNudge(at('2026-06-16T12:00'))
  await getNudge(at('2026-06-16T12:05'))
  await getNudge(at('2026-06-16T12:10'))
  expect(await db.nudges.count()).toBeLessThanOrEqual(2)
})

test('last contact in the future, malformed or unknown: never picked, nothing throws', () => {
  const now = at('2026-06-15T12:00')
  const odd = [person(1, '2027-01-01'), person(2, 'yesterday'), person(3, ''), person(4, '2026-13-45'), person(5, '15.1.2025')]
  expect(() => pickReconnect(odd, [], now)).not.toThrow()
  expect(pickReconnect(odd.slice(0, 4), [], now)).toBeUndefined()
  expect(pickReconnect([...odd, person(6, '2025-01-01')], [], now)?.id).toBe(6)
})

test('Helsinki midnight and the March clock change: days are whole calendar days', () => {
  // Clocks go forward at 03:00 on 29 March 2026. Monthly: late after 60 days.
  const p = person(1, '2026-01-28')
  expect(pickReconnect([p], [], at('2026-03-29T23:59'))).toBeUndefined() // 60 days
  expect(pickReconnect([p], [], at('2026-03-30T00:01'))?.id).toBe(1) // 61 days, just after midnight
  expect(pickReconnect([person(1, '2026-01-28')], [], at('2026-03-29T00:30'))).toBeUndefined() // 60 days, before the change
  expect(pickReconnect([person(1, '2026-01-28')], [], at('2026-03-29T04:30'))).toBeUndefined() // still the same day after it
  // October: clocks go back at 04:00 on 25 October 2026.
  expect(pickReconnect([person(1, '2026-08-26')], [], at('2026-10-25T23:59'))).toBeUndefined()
  expect(pickReconnect([person(1, '2026-08-26')], [], at('2026-10-26T00:00'))?.id).toBe(1)
})

test('the week turns at local midnight across the clock change', async () => {
  await db.people.bulkAdd([person(1, '2025-01-01'), person(2, '2025-02-01')])
  const first = (await getNudge(at('2026-03-23T00:01')))!
  await handleNudge(first.nudge.id, false)
  expect(await getNudge(at('2026-03-29T23:59'))).toBeNull() // day 6
  expect((await getNudge(at('2026-03-30T00:00')))?.people[0].id).toBe(2) // day 7
})

test('"I got in touch" while saving fails: nothing half-saved, the nudge stays', async () => {
  await db.people.bulkAdd([person(1, '2025-01-01')])
  const first = (await getNudge(at('2026-06-15T12:00')))!
  vi.spyOn(db.people, 'update').mockRejectedValueOnce(new Error('disk full'))
  await expect(handleNudge(first.nudge.id, true, at('2026-06-15T12:00'))).rejects.toThrow()
  expect((await db.nudges.get(first.nudge.id))!.actedOn).toBe(false)
  expect((await db.people.get(1))!.lastContact).toBe('2025-01-01')
  expect((await getNudge(at('2026-06-16T12:00')))?.nudge.id).toBe(first.nudge.id)
})

// Known bug (backup only, the form tidies tags): reasonOf counts blank entries (src/data/nudges.ts:10). Flip to test() when fixed.
test('a blank reach or introduce entry is not a concrete reason', async () => {
  await db.people.bulkAdd([person(1, '2025-01-01', { reach: [' '], introduce: [''] })])
  expect((await getNudge(at('2026-06-15T12:00')))?.reason).toBe('time')
})
