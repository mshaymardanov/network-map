import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { db, deletePerson, emptyData, getTask, replaceAll, savePerson, saveTask, canDoFromWhatTheyDid, listPeople, listWhatEveryoneDid, type PersonEdit } from '../../src/data'

// Edge cases for finding people by what they did. Made-up people only.
const now = new Date('2026-12-21T12:00:00')
beforeEach(() => replaceAll(emptyData()))
const add = (name: string, skills: string[] = []) =>
  savePerson(null, { name, circle: '', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '2026-12-01', tie: 'weak', contacts: [], notes: '', knowsByHand: [], skills: skills.map((label) => ({ label, level: 2 as const, example: '' })) })
const project = (name: string, start: string, members: [number, string, string][], end = '') => db.transaction('rw', [db.projects, db.projectMembers], async () => {
  const projectId = await db.projects.add({ name, description: '', start, end, source: 'typed', rawText: '', visibility: 'private' } as never)
  for (const [personId, role, example] of members) await db.projectMembers.add({ projectId, personId, role, example, skillIds: [], confirmedByUser: true } as never)
  return projectId
})
const need = async (label: string) => (await getTask(await saveTask({ description: 'The next project', kind: 'practical', needs: [{ label, similar: [] }] }), now))!.needs[0]
const ids = async (label: string) => (await need(label)).did.map((d) => d.person.id)

test('evaluator finds evaluation; a short word counts only in capitals on both sides', async () => {
  const a = await add('Ann Sample'), b = await add('Ben Sample')
  await project('P', '2022-01', [[a, 'Evaluator', ''], [b, '', 'Ran the vr sessions']])
  expect(await ids('Evaluation')).toEqual([a])
  expect(await ids('VR')).toEqual([]) // "vr" in lower case in the text is not counted, like "it" for IT
})
test('a skill written "vr" in lower case does not count the short word', async () => {
  const b = await add('Ben Sample')
  await project('P', '2022-01', [[b, '', 'Ran the VR sessions']])
  expect(await ids('vr')).toEqual([])
})

test('a role of only general words is never found', async () => {
  const a = await add('Ann Sample')
  await project('P', '2022-01', [[a, 'Partner, work package activity', '']])
  expect(await ids('Partner work')).toEqual([])
  expect(await ids('Project activities')).toEqual([])
})

test('no dates: the row has no year; with dates the latest project wins; one row per person', async () => {
  const a = await add('Ann Sample')
  await project('Undated', '', [[a, 'Budget', '']])
  let n = await need('Budget')
  expect(n.did.map((d) => [d.project, d.year])).toEqual([['Undated', '']])
  await project('Dated', '2020-01', [[a, 'Budget lead', '']])
  n = await need('Budget')
  expect(n.did.length).toBe(1)
  expect(n.did[0].project).toBe('Dated')
})

test('only the end date known', async () => {
  const a = await add('Ann Sample')
  await project('Ended', '', [[a, 'Budget', '']], '2019-06')
  expect((await need('Budget')).did[0].year).toBe('2019')
})

test('a deleted person is not listed and "Yes" on them fails cleanly', async () => {
  const a = await add('Ann Sample')
  await project('P', '2022-01', [[a, 'Budget', '']])
  const n = await need('Budget')
  await deletePerson(a)
  expect(await ids('Budget')).toEqual([])
  expect((await listWhatEveryoneDid()).length).toBe(0)
  await expect(canDoFromWhatTheyDid(a, n.skillId, 'Budget')).rejects.toThrow()
})

test('two quick Yes taps add the skill once', async () => {
  const a = await add('Ann Sample')
  await project('P', '2022-01', [[a, 'Budget', '']])
  const n = await need('Budget')
  const [x, y] = await Promise.all([canDoFromWhatTheyDid(a, n.skillId, 'Budget'), canDoFromWhatTheyDid(a, n.skillId, 'Budget')])
  expect([x, y].filter((v) => v !== null).length).toBe(1)
  expect(await db.personSkills.where({ personId: a }).count()).toBe(1)
})

test('listPeople returns roles and examples for the search', async () => {
  const a = await add('Ann Sample')
  await project('P', '2022-01', [[a, 'Budget', 'Kept the books']])
  expect((await listPeople()).find((p) => p.id === a)!.did).toEqual(['Budget', 'Kept the books'])
})

test('twenty-five people found, all listed once', async () => {
  const people = [] as number[]
  for (let i = 0; i < 25; i++) people.push(await add(`Person ${String.fromCharCode(65 + i)} Sample`))
  await project('Big', '2023-01', people.map((p) => [p, 'Moodle course', ''] as [number, string, string]))
  expect(new Set(await ids('Moodle')).size).toBe(25)
})
