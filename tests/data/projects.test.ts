import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { createBackup, db, emptyData, getPerson, getProject, listPeople, listProjects, updateProject, parseBackup, replaceAll, saveProjects, type PersonDraft, type ProjectDraft } from '../../src/data'

beforeEach(() => replaceAll(emptyData()))
const person = (p: Partial<PersonDraft> = {}): PersonDraft => ({ existingId: null, name: 'Ana Test', circle: 'HQ', relationshipType: 'work', role: 'Lead', example: '', skills: [{ label: 'Budgeting', level: 3, example: '' }], contacts: [], ...p })
const project = (people: PersonDraft[], p: Partial<ProjectDraft> = {}): ProjectDraft => ({ name: 'Trip', description: '', start: '', end: '2025-05-01', source: 'pasted', rawText: 'raw', people, ...p })

test('one new person in two projects is saved once, and skills are shared', async () => {
  await saveProjects([project([person()]), project([person({ name: ' ana  test ', skills: [{ label: 'budgeting', level: 1, example: '' }, { label: 'Singing', level: 2, example: '' }] })], { end: '2026-02-01' })], '2026-12-21')
  const people = await listPeople()
  expect(people).toHaveLength(1)
  expect(people[0]).toMatchObject({ name: 'Ana Test', lastContact: '2026-02-01', visibility: 'private', skills: ['Budgeting', 'Singing'] })
  expect(await db.skills.count()).toBe(2)
  expect(await db.projectMembers.count()).toBe(2)
  expect((await db.personSkills.toArray())[0].level).toBe(3)
  expect(parseBackup(await (await createBackup()).text()).people).toHaveLength(1)
})

test('a known person keeps their details; an unlinked same name becomes a second person', async () => {
  await saveProjects([project([person({ contacts: [{ kind: 'email', value: 'a@example.com' }] })])], '2026-12-21')
  const [{ id }] = await listPeople()
  await db.people.update(id, { circle: 'Friends of mine', tie: 'strong' })
  await saveProjects([project([person({ existingId: id, circle: 'Other', contacts: [{ kind: 'email', value: 'A@example.com' }, { kind: 'phone', value: '1' }] })], { end: '2020-01-01' })], '2026-12-21')
  expect(await db.people.get(id)).toMatchObject({ circle: 'Friends of mine', tie: 'strong', lastContact: '2025-05-01', contacts: [{ value: 'a@example.com' }, { value: '1' }] })
  await saveProjects([project([person()], { end: '2030-01-01' })], '2026-12-21')
  const people = await listPeople()
  expect(people).toHaveLength(2)
  expect(people.find((p) => p.id !== id)?.lastContact).toBe('2026-12-21') // never in the future
})

test('projects together: newest first, with role and skills used; a project page lists everyone who took part', async () => {
  await saveProjects([
    project([person({ role: 'Planner' }), person({ name: 'Bo Test', role: 'Driver', skills: [{ label: 'Driving', level: 2, example: '' }] })], { name: 'Old trip', end: '2020-01-01' }),
    project([person({ role: 'Lead', skills: [{ label: 'Singing', level: 2, example: '' }] })], { name: 'New trip', end: '2025-01-01' }),
  ], '2026-12-21')
  const ana = (await listPeople()).find((p) => p.name === 'Ana Test')!
  const { projects } = (await getPerson(ana.id))!
  expect(projects.map((p) => [p.name, p.role, p.used])).toEqual([['New trip', 'Lead', ['Singing']], ['Old trip', 'Planner', ['Budgeting']]])
  const old = (await getProject(projects[1].id))!
  expect(old.project.name).toBe('Old trip')
  expect(old.members.map((m) => [m.name, m.role, m.used])).toEqual([['Ana Test', 'Planner', ['Budgeting']], ['Bo Test', 'Driver', ['Driving']]])
  expect(await getProject(9999)).toBeUndefined()
})

test('projects list: newest first by end, else start, else when added; with who took part; edits are saved and trimmed', async () => {
  await saveProjects([
    project([person()], { name: 'Old', end: '2020-01-01' }),
    project([person(), person({ name: 'Bo Test' })], { name: 'New', end: '2026-01-01' }),
    project([], { name: 'Undated A', end: '' }),
    project([], { name: 'Started', start: '2024-05-01', end: '' }),
    project([], { name: 'Undated B', end: '' }),
  ], '2026-12-21')
  const list = await listProjects()
  expect(list.map((p) => p.name)).toEqual(['New', 'Started', 'Old', 'Undated B', 'Undated A'])
  expect(list[0].people).toHaveLength(2)
  await updateProject(list[0].id, { name: '  Newer ', description: ' A trip ', start: '2025-12-01', end: '2026-01-01' })
  expect((await getProject(list[0].id))!.project).toMatchObject({ name: 'Newer', description: 'A trip', start: '2025-12-01' })
  await expect(updateProject(999, { name: 'x', description: '', start: '', end: '' })).rejects.toThrow()
})
