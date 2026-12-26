import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { backupIsDue, createBackup, db, emptyData, fillIfEmpty, isLocked, parseBackup, readAll, replaceAll, sampleData, unlockBackup } from '../../src/data'

beforeEach(() => replaceAll(emptyData()))

test('sample data survives backup, clear and restore unchanged', async () => {
  await replaceAll(sampleData())
  const before = await readAll()
  expect(before.people).toHaveLength(60)
  const text = await (await createBackup()).text()
  await replaceAll(emptyData())
  expect(await db.people.count()).toBe(0)
  await replaceAll(parseBackup(text))
  expect(await readAll()).toEqual(before)
})

test('every id used in the sample data exists', () => {
  const d = sampleData(), people = new Set(d.people.map((p) => p.id))
  for (const c of d.connections) expect(people.has(c.personA) && people.has(c.personB) && c.personA !== c.personB).toBe(true)
  for (const m of d.projectMembers) expect(people.has(m.personId)).toBe(true)
})

test('bad files are refused', async () => {
  const good = JSON.parse(await (await createBackup()).text())
  const person = { ...sampleData().people[0] }
  const withPeople = (...people: unknown[]) => JSON.stringify({ ...good, data: { ...good.data, people } })
  expect(parseBackup(withPeople(person)).people).toEqual([person])
  expect(() => parseBackup('hello')).toThrow('not-a-backup')
  expect(() => parseBackup('null')).toThrow('not-a-backup')
  expect(() => parseBackup(JSON.stringify({ ...good, version: 2 }))).toThrow('newer-version')
  expect(() => parseBackup(JSON.stringify({ ...good, data: {} }))).toThrow('damaged')
  expect(() => parseBackup(withPeople(person, person))).toThrow('damaged')
  expect(() => parseBackup(withPeople({ ...person, relationshipType: 'enemy' }))).toThrow('people.relationshipType')
  expect(() => parseBackup(withPeople({ ...person, contacts: [{ kind: 'fax', value: '1' }] }))).toThrow('people.contacts')
  expect(parseBackup(withPeople({ ...person, apiKey: 'x' })).people[0]).not.toHaveProperty('apiKey')
})

test('a failed replace keeps the old data', async () => {
  await replaceAll(sampleData())
  const broken = sampleData()
  broken.nudges = [{ id: 1 }, { id: 1 }] as never
  await expect(replaceAll(broken)).rejects.toThrow()
  expect(await db.people.count()).toBe(60)
})

test('new people and projects are private, new skills unconfirmed', async () => {
  const id = await db.people.add({ name: 'Test' } as never)
  expect(await db.people.get(id)).toMatchObject({ visibility: 'private', contacts: [] })
  const p = await db.projects.add({ name: 'Test' } as never)
  expect((await db.projects.get(p))?.visibility).toBe('private')
  const s = await db.personSkills.add({ personId: id, skillId: 1 } as never)
  expect((await db.personSkills.get(s))?.confirmedByUser).toBe(false)
})

test('sample data never replaces existing data, even a single task', async () => {
  await db.tasks.add({ description: 'x', date: '', status: 'open', kind: 'practical', skillIds: [], similar: [] })
  expect(await fillIfEmpty(sampleData())).toBe(false)
  expect(await db.people.count()).toBe(0)
  expect(await db.tasks.count()).toBe(1)
})

test('backup reminder', () => {
  const now = Date.parse('2026-12-21')
  expect(backupIsDue('', 0, now)).toBe(false)
  expect(backupIsDue('', 1, now)).toBe(true)
  expect(backupIsDue('2026-12-18', 1, now)).toBe(false)
  expect(backupIsDue('2026-12-10', 1, now)).toBe(true)
  // "Later" waits 7 days or 10 new people, whichever comes first.
  const later = { at: new Date(now - 6 * 864e5).toISOString(), people: 5 }
  expect(backupIsDue('', 14, now, later)).toBe(false)
  expect(backupIsDue('', 15, now, later)).toBe(true)
  expect(backupIsDue('', 5, now + 2 * 864e5, later)).toBe(true)
  expect(backupIsDue('', 5, now, { at: '', people: 0 })).toBe(true)
})

test('a locked backup opens only with its password and hides everything', async () => {
  await replaceAll(sampleData())
  const plain = await (await createBackup()).text()
  const file = await createBackup(new Date('2026-12-24T10:00:00Z'), 'correct horse')
  const text = await file.text()
  expect(file.name).toBe('network-map-backup-2026-12-24-locked.json')
  expect(isLocked(text)).toBe(true)
  expect(isLocked(plain)).toBe(false)
  expect(isLocked('nope')).toBe(false)
  expect(text).not.toContain('Lena')
  expect(text).not.toContain('people')
  expect(() => parseBackup(text)).toThrow('not-a-backup')
  await expect(unlockBackup(text, 'wrong horse')).rejects.toThrow('wrong-password')
  const opened = JSON.parse(await unlockBackup(text, 'correct horse'))
  expect(opened.data).toEqual(JSON.parse(plain).data)
  // Two locks of the same data differ (fresh salt and iv).
  expect(await (await createBackup(new Date(), 'correct horse')).text()).not.toBe(text)
})

test('a changed or broken locked file is refused', async () => {
  const text = await (await createBackup(new Date(), 'secret12')).text()
  const file = JSON.parse(text)
  const flipped = (file.data[5] === 'A' ? 'B' : 'A')
  const changed = JSON.stringify({ ...file, data: file.data.slice(0, 5) + flipped + file.data.slice(6) })
  await expect(unlockBackup(changed, 'secret12')).rejects.toThrow('wrong-password')
  await expect(unlockBackup(JSON.stringify({ ...file, iv: 'AAAA' }), 'secret12')).rejects.toThrow('damaged')
  await expect(unlockBackup(JSON.stringify({ ...file, salt: 5 }), 'secret12')).rejects.toThrow('damaged')
  await expect(unlockBackup('not json', 'secret12')).rejects.toThrow('damaged')
})
