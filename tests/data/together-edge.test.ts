import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { db, deletePerson, emptyData, getPerson, getProject, listPeople, replaceAll, saveProjects, type PersonDraft, type ProjectDraft } from '../../src/data'

// Made-up people and projects only.
beforeEach(() => replaceAll(emptyData()))
const person = (p: Partial<PersonDraft> = {}): PersonDraft => ({ existingId: null, name: 'Ana Test', circle: 'HQ', relationshipType: 'work', role: '', example: '', skills: [], contacts: [], ...p })
const project = (name: string, start: string, end: string, people: PersonDraft[]): ProjectDraft => ({ name, description: '', start, end, source: 'pasted', rawText: '', people })
const anaId = async () => (await listPeople()).find((p) => p.name === 'Ana Test')!.id

test('projects come newest first; ones with no dates come last', async () => {
  await saveProjects([
    project('No dates', '', '', [person()]),
    project('Old', '2020-01', '2020-03', [person()]),
    project('Ongoing', '2024-05', '', [person()]),
    project('Recent', '2023-01', '2025-06', [person()]),
  ])
  expect((await getPerson(await anaId()))!.projects.map((p) => p.name)).toEqual(['Recent', 'Ongoing', 'Old', 'No dates'])
})

test('a person with many projects gets every one of them', async () => {
  await saveProjects(Array.from({ length: 30 }, (_, i) => project(`Project ${i}`, '', `20${10 + i}-01`, [person()])))
  const { projects } = (await getPerson(await anaId()))!
  expect(projects).toHaveLength(30)
  expect(projects[0].name).toBe('Project 29')
})

test('skills used are the ones from that project only', async () => {
  await saveProjects([project('A', '', '2024-01', [person({ skills: [{ label: 'Baking', level: 2, example: '' }] })])])
  const id = await anaId()
  await saveProjects([project('B', '', '2025-01', [person({ existingId: id, skills: [{ label: 'Singing', level: 3, example: '' }] })])])
  expect((await getPerson(id))!.projects.map((p) => [p.name, p.used])).toEqual([['B', ['Singing']], ['A', ['Baking']]])
})

test('a project that no longer exists is undefined', async () => {
  expect(await getProject(999)).toBeUndefined()
})

test('a deleted member drops out of the project page; the others stay', async () => {
  await saveProjects([project('Trip', '', '', [person(), person({ name: 'Ben Test' })])])
  const [{ id: projectId }] = await db.projects.toArray()
  await deletePerson(await anaId())
  expect((await getProject(projectId))!.members.map((m) => m.name)).toEqual(['Ben Test'])
})

test('the same known person linked twice in one project shows that project once', async () => {
  await saveProjects([project('First', '', '2024-01', [person()])])
  const id = await anaId()
  await saveProjects([project('Trip', '', '2025-01', [person({ existingId: id, role: 'Driver' }), person({ name: 'Ana T.', existingId: id, role: 'Cook' })])])
  const names = (await getPerson(id))!.projects.map((p) => p.name)
  expect(names).toEqual(['Trip', 'First'])
  const trip = (await db.projects.toArray()).find((p) => p.name === 'Trip')!
  expect((await getProject(trip.id))!.members.map((m) => m.personId)).toEqual([id])
})
