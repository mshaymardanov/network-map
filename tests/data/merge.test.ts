import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { db, emptyData, mergePeople, replaceAll, savePerson, type PersonEdit } from '../../src/data'

// "This is the same person as…". Made-up people only.
beforeEach(() => replaceAll(emptyData()))
const add = (name: string, p: Partial<PersonEdit> = {}, skills: [string, 1 | 2 | 3 | 4][] = []) =>
  savePerson(null, { name, circle: '', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '2025-01-01', tie: 'weak', contacts: [], notes: '', knowsByHand: [], ...p, skills: skills.map(([label, level]) => ({ label, level, example: '' })) })

test('two people become one: projects, skills, contacts, asks and links are all kept, nothing points at the old one', async () => {
  const other = await add('Bo Sample')
  const keep = await add('Dr. Piotr Zielny', { circle: 'Hill College', contacts: [{ kind: 'email', value: 'a@b.test' }], notes: 'Met in spring', knowsByHand: [other] }, [['Budgeting', 2], ['Evaluation', 3]])
  const gone = await add('Piotr Zielny', { circle: 'River Lab', lastContact: '2026-06-01', contacts: [{ kind: 'email', value: 'A@b.test' }, { kind: 'phone', value: '123' }], notes: 'Plays chess', knowsByHand: [other, keep] }, [['Budgeting', 4], ['Video', 2]])
  const p1 = await db.projects.add({ name: 'One', description: '', start: '2020-01-01', end: '', source: 'typed', rawText: '', visibility: 'private' } as never)
  const p2 = await db.projects.add({ name: 'Two', description: '', start: '2022-01-01', end: '', source: 'typed', rawText: '', visibility: 'private' } as never)
  await db.projectMembers.bulkAdd([{ projectId: p1, personId: keep, role: 'evaluation', example: '', skillIds: [], confirmedByUser: true }, { projectId: p1, personId: gone, role: 'budget', example: '', skillIds: [], confirmedByUser: true }, { projectId: p2, personId: gone, role: 'video', example: '', skillIds: [], confirmedByUser: true }] as never)
  const task = await db.tasks.add({ description: 'x', date: '2026-01-01', status: 'open', kind: 'practical', skillIds: [], similar: [] } as never)
  await db.asks.add({ taskId: task, personId: gone, skillId: 1, size: 'advice', message: 'Hi', dateSent: '2026-01-02', outcome: null, thanked: false, contactBefore: null, referralPersonId: null } as never)
  await db.nudges.add({ type: 'reconnect', personIds: [gone], reason: 'time', dateShown: '2026-01-01', actedOn: true } as never)

  await mergePeople(keep, gone)
  expect(await db.people.get(gone)).toBeUndefined()
  const p = (await db.people.get(keep))!
  expect(p).toMatchObject({ name: 'Dr. Piotr Zielny', circle: 'Hill College', otherCircles: ['River Lab'], lastContact: '2026-06-01', notes: 'Met in spring\n\nPlays chess' })
  expect(p.contacts.map((c) => c.value)).toEqual(['a@b.test', '123'])
  expect((await db.projectMembers.toArray()).map((m) => [m.projectId, m.personId, m.role])).toEqual([[p1, keep, 'evaluation, budget'], [p2, keep, 'video']])
  const skills = await db.personSkills.where({ personId: keep }).toArray()
  expect(skills).toHaveLength(3)
  expect(Math.max(...skills.map((s) => s.level))).toBe(4) // Budgeting: the higher level
  expect((await db.asks.toArray())[0].personId).toBe(keep)
  expect((await db.nudges.toArray())[0].personIds).toEqual([keep])
  const links = await db.connections.toArray()
  expect(links.map((c) => [c.personA, c.personB].sort())).toEqual([[other, keep].sort()]) // one link to Bo, none to themselves
  expect(await db.personSkills.where({ personId: gone }).count()).toBe(0)
})

test('a person cannot be merged with themselves or with someone gone', async () => {
  const a = await add('Ada Example')
  await expect(mergePeople(a, a)).rejects.toThrow()
  await expect(mergePeople(a, 999)).rejects.toThrow()
  expect(await db.people.get(a)).toBeDefined()
})
