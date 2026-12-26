import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { db, emptyData, fillIfEmpty, listPeople, removeSample, replaceAll, sampleData, sampleOpen, savePerson, saveProjects, type PersonEdit } from '../../src/data'

beforeEach(() => replaceAll(emptyData()))
const project = (existingId: number | null = null) => ({ name: 'Trip', description: '', start: '', end: '2025-05-01', source: 'pasted' as const, rawText: '', people: [{ existingId, name: 'Lena Berg', circle: 'HQ', relationshipType: 'work' as const, role: '', example: '', skills: [], contacts: [] }] })
const newPerson: PersonEdit = { name: 'Ana Test', circle: 'HQ', relationshipType: 'work', tie: 'weak', contactFrequency: 'rarely', lastContact: '', contacts: [], notes: '', skills: [], knowsByHand: [1] }

test('the sample is open while every project is a sample one; removing it clears it', async () => {
  expect(await sampleOpen()).toBe(false)
  await fillIfEmpty(sampleData())
  expect(await sampleOpen()).toBe(true)
  await db.skillPairs.add({ id: 1, task: 'x', skills: [] } as never) // AI answers are kept
  expect(await removeSample()).toBe(true)
  expect(await db.people.count()).toBe(0)
  expect(await db.skillPairs.count()).toBe(1)
})

test('saving the first real project replaces the sample; a sample person picked as known becomes a new person', async () => {
  await fillIfEmpty(sampleData())
  await saveProjects([project(1)], '2026-12-25')
  const people = await listPeople()
  expect(people.map((p) => p.name)).toEqual(['Lena Berg'])
  expect(people[0].id).not.toBe(1)
  expect(await sampleOpen()).toBe(false)
})

test('a new person replaces the sample, editing a sample person does not, and real data is never removed', async () => {
  await fillIfEmpty(sampleData())
  const lena = (await db.people.get(1))!
  await savePerson(1, { ...newPerson, name: lena.name, knowsByHand: [] })
  expect(await db.people.count()).toBe(60)
  await savePerson(null, newPerson)
  expect((await listPeople()).map((p) => p.name)).toEqual(['Ana Test'])
  expect(await db.connections.count()).toBe(0) // the made-up person they knew is gone
  await saveProjects([project()], '2026-12-25')
  expect(await removeSample()).toBe(false)
  expect(await db.people.count()).toBe(2)
})
