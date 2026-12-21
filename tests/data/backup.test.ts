import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { backupIsDue, createBackup, db, emptyData, fillIfEmpty, parseBackup, readAll, replaceAll, sampleData } from '../../src/data'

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
})
