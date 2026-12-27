import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { createBackup, db, deleteTask, emptyData, getTask, listTasks, listUsedSkills, parseBackup, rankMatches, replaceAll, sampleData, savePerson, saveTask, type Match, type Person, type PersonEdit } from '../../src/data'

const now = new Date('2026-12-21T12:00:00')
beforeEach(() => replaceAll(emptyData()))
const add = (name: string, skills: [string, 1 | 2 | 3 | 4][], p: Partial<PersonEdit> = {}) =>
  savePerson(null, { name, circle: '', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '2026-12-01', tie: 'weak', contacts: [], notes: '', knowsByHand: [], ...p, skills: skills.map(([label, level]) => ({ label, level, example: '' })) })

test('the kind of task decides the order', () => {
  const m = (name: string, level: Match['level'], tie: Person['tie'], lastContact = '2026-12-01', via: string | null = null) => ({ person: { name, tie, lastContact } as Person, level, via })
  const all = [m('Close', 2, 'strong'), m('Weak', 2, 'weak'), m('Expert', 3, 'strong'), m('Unknown', 2, 'weak', ''), m('Similar', 3, 'weak', '2026-11-01', 'x')]
  const order = (kind: Parameters<typeof rankMatches>[0]) => rankMatches(kind, all).map((x) => x.person.name)
  expect(order('practical')).toEqual(['Expert', 'Close', 'Weak', 'Similar', 'Unknown'])
  expect(order('information')).toEqual(['Weak', 'Similar', 'Unknown', 'Expert', 'Close'])
  expect(order('support')).toEqual(['Expert', 'Close', 'Weak', 'Similar', 'Unknown'])
})

test('direct, similar and dormant matches, with someone who can introduce', async () => {
  const ana = await add('Ana', [['Design', 2], ['Drawing', 4]])
  const old = await add('Old', [['design', 4]], { lastContact: '2020-01-01' })
  await add('Bo', [['Drawing', 3]])
  const cy = await add('Cy', [], { tie: 'strong', knowsByHand: [old] })
  const id = await saveTask({ description: ' Make a poster ', kind: 'practical', needs: [{ label: 'Design', similar: ['Drawing', 'Nothing like it'] }, { label: 'design ', similar: [] }, { label: 'Printing', similar: [] }, { label: ' ', similar: [] }] })
  const { task, needs } = (await getTask(id, now))!
  expect(task).toMatchObject({ description: 'Make a poster', status: 'open' })
  expect(needs.map((n) => n.label)).toEqual(['Design', 'Printing'])
  expect(needs[0].matches.map((m) => [m.person.id === ana ? 'Ana' : m.person.name, m.level, m.via])).toEqual([['Ana', 2, null], ['Bo', 3, 'Drawing']])
  expect(needs[0].dormant.map((m) => [m.person.id, m.introducer?.id])).toEqual([[old, cy]])
  expect(needs[1]).toMatchObject({ matches: [], dormant: [], mayKnow: [] }) // knowing others is no reason; the dormant person is not suggested
  void cy
  expect(await listUsedSkills()).not.toContain('Printing')

  await add('New', [['printing', 1]]) // someone added later shows up by themselves
  expect((await getTask(id, now))!.needs[1]).toMatchObject({ matches: [{ person: { name: 'New' } }], mayKnow: [] })
  expect(parseBackup(await (await createBackup()).text()).tasks[0].similar).toHaveLength(1)
  await deleteTask(id)
  expect((await db.skills.toArray()).map((s) => s.label).sort()).toEqual(['Design', 'Drawing', 'Printing']) // Printing is used by New
  expect(await listTasks()).toEqual([])
  expect(await getTask(id)).toBeUndefined()
})

test('a backup whose task points at a missing similar skill is refused', async () => {
  const data = sampleData()
  data.tasks.push({ id: 1, description: '', date: '', status: 'open', kind: 'practical', skillIds: [1], similar: [[1, 999]] })
  await replaceAll(data)
  const text = await (await createBackup()).text()
  expect(() => parseBackup(text)).toThrow('damaged')
})

test('may know someone only with a recorded reason: reach first, then a project, then a circle', async () => {
  const reach = await add('Reach', [], { reach: ['Beekeeping society'] } as Partial<PersonEdit>)
  const circle = await add('Circle', [], { circle: 'Beekeepers' })
  const intro = await add('Intro', [], { introduce: ['Local beekeeping club'] } as Partial<PersonEdit>)
  await add('Busy', [], { tie: 'strong' }) // knows people, but nothing links them to bees
  await add('Gone', [], { reach: ['Beekeeping'], lastContact: '2020-01-01' } as Partial<PersonEdit>)
  const pid = await db.projects.add({ name: 'Honey fair', description: 'Selling honey from our beekeeping', start: '', end: '', source: 'typed', rawText: '', visibility: 'private' } as never)
  const proj = await add('Proj', [])
  await db.projectMembers.add({ projectId: pid, personId: proj, role: '', skillIds: [], example: '', confirmedByUser: true } as never)
  const id = await saveTask({ description: 'x', kind: 'practical', needs: [{ label: 'Beekeeping', similar: [] }, { label: 'Juggling', similar: [] }] })
  const { needs } = (await getTask(id, now))!
  expect(needs[0].mayKnow.map((m) => [m.person.id, m.by, m.what])).toEqual([[intro, 'introduce', 'Local beekeeping club'], [reach, 'reach', 'Beekeeping society'], [proj, 'project', 'Honey fair'], [circle, 'circle', 'Beekeepers']])
  expect(needs[1].mayKnow).toEqual([]) // no reason: nobody is listed
})

test('sample: reach finds a route, and matches name the project', async () => {
  await replaceAll(sampleData(now))
  const id = await saveTask({ description: 'x', kind: 'practical', needs: [{ label: 'Venue hire', similar: [] }, { label: 'Photography', similar: [] }] })
  const { needs } = (await getTask(id, now))!
  expect(needs[0].mayKnow.map((m) => [m.person.name, m.by])).toEqual([['Sana Pohl', 'reach']])
  expect([...needs[1].matches, ...needs[1].dormant].find((m) => m.person.name === 'Lena Berg')?.project).toBe('Spring open day')
  expect((await db.tasks.get(id))!.skillIds).toHaveLength(2)
})
