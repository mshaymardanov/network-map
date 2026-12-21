import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { db, emptyData, listPeople, replaceAll, saveProjects, type PersonDraft, type ProjectDraft } from '../../src/data'

beforeEach(() => replaceAll(emptyData()))
const person = (p: Partial<PersonDraft> = {}): PersonDraft => ({ existingId: null, name: 'Ana Test', circle: 'HQ', relationshipType: 'work', role: '', example: '', skills: [], contacts: [], ...p })
const project = (people: PersonDraft[]): ProjectDraft => ({ name: 'Trip', description: '', start: '', end: '', source: 'pasted', rawText: '', people })

test('two different new people with one name in one project stay two people', async () => {
  await saveProjects([project([person({ circle: 'Bakery' }), person({ circle: 'Choir' })])])
  expect(await listPeople()).toHaveLength(2)
})
test('a new skill level chosen for a known person is saved', async () => {
  await saveProjects([project([person({ skills: [{ label: 'Budgeting', level: 1, example: '' }] })])])
  const [{ id }] = await listPeople()
  await saveProjects([project([person({ existingId: id, skills: [{ label: 'Budgeting', level: 4, example: '' }] })])])
  expect((await db.personSkills.toArray())[0].level).toBe(4)
})
test('unlinking a known name in one project does not touch the known person', async () => {
  await saveProjects([project([person()])])
  const [{ id }] = await listPeople()
  await saveProjects([project([person({ skills: [{ label: 'Singing', level: 2, example: '' }] })]), project([person({ existingId: id })])])
  const people = await listPeople()
  expect(people).toHaveLength(2)
  expect(people.find((p) => p.id === id)?.skills).toEqual([])
})
