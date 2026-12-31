import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { db, emptyData, getTask, replaceAll, savePerson, saveTask, type PersonEdit } from '../../src/data'

// Search what people did in projects (role and example), without AI. Made-up people only.
const now = new Date('2026-12-21T12:00:00')
beforeEach(() => replaceAll(emptyData()))
const add = (name: string, skills: string[] = [], p: Partial<PersonEdit> = {}) =>
  savePerson(null, { name, circle: '', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '2026-12-01', tie: 'weak', contacts: [], notes: '', knowsByHand: [], ...p, skills: skills.map((label) => ({ label, level: 2 as const, example: '' })) })
const project = (name: string, start: string, members: [number, string, string][]) => db.transaction('rw', [db.projects, db.projectMembers], async () => {
  const projectId = await db.projects.add({ name, description: '', start, end: '', source: 'typed', rawText: '', visibility: 'private' } as never)
  for (const [personId, role, example] of members) await db.projectMembers.add({ projectId, personId, role, example, skillIds: [], confirmedByUser: true } as never)
})
const need = async (label: string) => (await getTask(await saveTask({ description: 'The next project', kind: 'practical', needs: [{ label, similar: [] }] }), now))!.needs[0]

test('a role is found: Tom did Dissemination, so it is not a gap', async () => {
  const tom = await add('Tom Example', ['Recruiting companies'])
  await project('Green Steps', '2023-02', [[tom, 'Dissemination', '']])
  const n = await need('Dissemination')
  expect(n.did.map((d) => [d.person.id, d.words, d.project, d.year])).toEqual([[tom, 'Dissemination', 'Green Steps', '2023']])
})

test('roles and examples by meaningful words; general project words and EU or WP do not count', async () => {
  const eva = await add('Eva Sample'), mo = await add('Mo Madeup'), vic = await add('Vic Test', [], { lastContact: '2020-01-01' }), wp = await add('Wes Pack')
  await project('Old course', '2021-05', [[eva, 'Evaluation lead', ''], [mo, 'Partner', 'Built the online course in Moodle'], [vic, '', 'Ran the VR sessions'], [wp, 'WP lead for the EU project, final external work package activity', '']])
  await project('Newer course', '2024-01', [[eva, 'Evaluation lead', 'Wrote the evaluation plan']])
  const ids = async (label: string) => (await need(label)).did.map((d) => d.person.id)
  expect(await ids('External evaluation')).toEqual([eva])
  expect((await need('External evaluation')).did[0]).toMatchObject({ project: 'Newer course', year: '2024' }) // one row, the latest project
  expect(await ids('Moodle')).toEqual([mo])
  expect(await ids('VR training')).toEqual([vic]) // not in touch for a year still counts
  expect(await ids('Carpentry')).toEqual([])
  expect(await ids('EU project work package')).toEqual([])
  expect(await ids('Final external activity')).toEqual([])
})

test('someone who has the skill, or a close skill, is not listed again from what they did', async () => {
  const ana = await add('Ana Example', ['Dissemination'])
  await project('Green Steps', '2023-02', [[ana, 'Dissemination', '']])
  const n = await need('Dissemination')
  expect(n.matches.map((m) => m.person.id)).toEqual([ana])
  expect(n.did).toEqual([])
})

test('"Yes, they can do this" gives the skill at level 2 with what they did, so they become a match; Undo takes it back', async () => {
  const { canDoFromWhatTheyDid, undoCanDo } = await import('../../src/data')
  const tom = await add('Tom Example')
  await project('Green Steps', '2023-02', [[tom, 'Dissemination', 'Ran the newsletter']])
  const n = await need('Dissemination')
  const id = (await canDoFromWhatTheyDid(tom, n.skillId, n.did[0].words))!
  const after = (await getTask((await db.tasks.toArray())[0].id, now))!.needs[0]
  expect(after.matches.map((m) => [m.person.id, m.level, m.example])).toEqual([[tom, 2, 'Dissemination · Ran the newsletter']])
  expect(after.did).toEqual([])
  expect(await canDoFromWhatTheyDid(tom, n.skillId, 'again')).toBeNull()
  await undoCanDo(id)
  expect((await getTask((await db.tasks.toArray())[0].id, now))!.needs[0].did.map((d) => d.person.id)).toEqual([tom])
})

test('everyone who did something, latest project first, one row each', async () => {
  const { whatTheyDid } = await import('../../src/data')
  const a = await add('Ada Example'), b = await add('Bo Sample'), c = await add('Cy Madeup')
  await project('Old', '2020-01', [[a, 'Budget', ''], [b, 'Venue', ''], [c, '', '']])
  await project('New', '2025-03', [[a, 'Final report', '']])
  const [people, projects, members] = await Promise.all([db.people.toArray(), db.projects.toArray(), db.projectMembers.toArray()])
  expect(whatTheyDid(people, projects, members).map((d) => [d.person.name, d.words, d.project])).toEqual([['Ada Example', 'Final report', 'New'], ['Bo Sample', 'Venue', 'Old']])
})

test('the AI task request holds no names, roles or examples, also after "Yes, they can do this"', async () => {
  const { canDoFromWhatTheyDid, listUsedSkills } = await import('../../src/data')
  const { taskRequest } = await import('../../src/ai/splitTask')
  const tom = await add('Tom Example', ['Recruiting companies'])
  await project('Green Steps', '2023-02', [[tom, 'Dissemination lead', 'Ran the newsletter in Moodle']])
  const n = await need('Dissemination')
  await canDoFromWhatTheyDid(tom, n.skillId, n.did[0].words)
  const sent = JSON.stringify(taskRequest('Find someone for the next project', await listUsedSkills()))
  for (const secret of ['Tom', 'Example', 'Green Steps', 'lead', 'newsletter', 'Moodle']) expect(sent).not.toContain(secret)
  expect(sent).toContain('Dissemination') // the skill name only
})

test('a short word counts only when it is written in capitals in what they did too: "IT" does not find "Did it all on time"', async () => {
  const a = await add('Ada Example'), b = await add('Bo Sample')
  await project('Old', '2022-01', [[a, 'Did it all on time', ''], [b, 'IT support', '']])
  expect((await need('IT')).did.map((d) => d.person.id)).toEqual([b])
})

test('after "No, not this" for a close skill, its people do not come back under what they did', async () => {
  const { setSkillPair } = await import('../../src/data')
  const gil = await add('Gil Madeup', ['Grant writing'])
  await project('Old', '2022-01', [[gil, 'Partner', 'Writing grant applications for the school']])
  expect((await need('Writing grant applications')).close.map((c) => c.label)).toEqual(['Grant writing'])
  await setSkillPair('Writing grant applications', 'Grant writing', false)
  expect((await need('Writing grant applications')).did).toEqual([])
})

test('"Team member" says nothing about a skill: a need for team building does not find everyone who was a member', async () => {
  const a = await add('Ada Example'), b = await add('Bo Sample')
  await project('Old', '2022-01', [[a, 'Team member', ''], [b, 'Ran the team building days', '']])
  expect((await need('Team building')).did.map((d) => d.person.id)).toEqual([b])
})
