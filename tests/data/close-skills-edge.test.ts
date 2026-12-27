import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { beforeEach, describe, expect, test } from 'vitest'
import { closeWording, countData, createBackup, db, deletePerson, deleteTask, emptyData, getTask, isDormant, parseBackup, replaceAll, sampleData, saveTask, setSkillPair, unlockBackup } from '../../src/data'
import { emptyData as oldEmpty } from './fixtures'

const WGA = 'Writing grant applications'
const holders = async (label: string) => {
  const skill = (await db.skills.toArray()).find((s) => s.label === label)!
  return (await db.personSkills.where({ skillId: skill.id }).toArray()).map((s) => s.personId)
}
const need = async (label: string, similar: string[] = []) => (await getTask(await saveTask({ description: 'A task', kind: 'practical', needs: [{ label, similar }] })))!.needs[0]

// Runs first, before anything opens the app's database: a phone that still has version 1 keeps its data.
test('an existing version 1 database opens as version 2 with its data and an empty skillPairs table', async () => {
  const old = new Dexie('network-map')
  old.version(1).stores({ people: '++id', projects: '++id', projectMembers: '++id, projectId, personId', skills: '++id', personSkills: '++id, personId, skillId', connections: '++id, personA, personB', tasks: '++id', taskMatches: '++id, taskId', asks: '++id, taskId, personId', offers: '++id', nudges: '++id' })
  await old.table('skills').add({ label: 'Carpentry', taxonomyRef: '', parentId: null })
  old.close()
  expect((await db.skills.toArray()).map((s) => s.label)).toEqual(['Carpentry'])
  expect(await db.skillPairs.count()).toBe(0)
  await setSkillPair('Carpentry', 'Woodwork', true)
  expect(await db.skillPairs.count()).toBe(1)
})

describe('with the sample people', () => {
  beforeEach(() => replaceAll(sampleData()))

  test('more general words: none of these share a meaningful word', () => {
    for (const [a, b] of [['Managing budgets', 'Managing people'], ['Running workshops', 'Running events'], ['Event planning', 'Project planning'], ['Making videos', 'Making furniture']]) expect(closeWording(a, b), `${a} / ${b}`).toBe(false)
    expect(closeWording('', WGA)).toBe(false)
    expect(closeWording('   ', '   ')).toBe(false)
    expect(closeWording('GRANT  WRITING', WGA)).toBe(true)
  })

  // BUG (low): only the "-ing" forms are in the list of general words, because words are cut to five letters
  // ("writing" -> "writi", but "write" stays "write"; "plan" stays "plan"). "Write songs" then matches "Write grant applications".
  test('other forms of the general words do not count either', () => {
    expect(closeWording('Write songs', 'Write grant applications')).toBe(false)
    expect(closeWording('Plan a budget', 'Plan events')).toBe(false)
  })

  test('someone who has the needed skill and the close one is listed once, as a match, not under the close match', async () => {
    const [both, ...rest] = await holders(WGA)
    const id = await saveTask({ description: 'A', kind: 'practical', needs: [{ label: 'Grant writing', similar: [] }] })
    const skillId = (await db.tasks.get(id))!.skillIds[0]
    await db.personSkills.add({ personId: both, skillId, level: 3, example: '', confirmedByUser: true } as never)
    const n = (await getTask(id))!.needs[0]
    expect([...n.matches, ...n.dormant].map((m) => m.person.id)).toEqual([both])
    expect(n.close.map((c) => c.people.map((p) => p.id).sort())).toEqual([[...rest].sort()])
    expect(n.mayKnow).toEqual([])
  })

  test('close matches include dormant people, and a yes sorts them into the dormant list', async () => {
    const ids = await holders(WGA)
    const people = await db.people.bulkGet(ids)
    const n = await need('Grant writing')
    expect(n.close[0].people.map((p) => p.id).sort()).toEqual([...ids].sort())
    await setSkillPair('Grant writing', WGA, true)
    const after = await need('Grant writing')
    const dormant = people.filter((p) => isDormant(p!)).map((p) => p!.id)
    expect(after.dormant.map((m) => m.person.id).sort()).toEqual(dormant.sort())
    expect(after.dormant.every((m) => m.via === WGA)).toBe(true)
  })

  test('the only helpers are a close match: after deleting them nobody is listed without a recorded reason', async () => {
    const id = await saveTask({ description: 'A', kind: 'practical', needs: [{ label: 'Grant writing', similar: [] }] })
    for (const p of await holders(WGA)) await deletePerson(p)
    const n = (await getTask(id))!.needs[0]
    expect(n.close).toEqual([])
    expect(n.matches.length + n.dormant.length).toBe(0)
    expect(n.mayKnow).toEqual([]) // nobody in the sample has reach, a project or a circle about grants
  })

  test('a yes survives deleting the people who had the skill and comes back when someone has it again', async () => {
    await setSkillPair('Grant writing', WGA, true)
    for (const p of await holders(WGA)) await deletePerson(p)
    let n = await need('Grant writing')
    expect(n.chosen).toEqual([]) // nobody holds it, so nothing to list
    expect(await db.skillPairs.count()).toBe(1)
    const skill = await db.skills.add({ label: 'writing grant APPLICATIONS', taxonomyRef: '', parentId: null })
    await db.personSkills.add({ personId: 1, skillId: skill, level: 2, example: '', confirmedByUser: true } as never)
    n = await need('Grant writing')
    expect(n.chosen).toEqual(['writing grant APPLICATIONS'])
    expect(n.matches.length + n.dormant.length).toBe(1)
  })

  test('answers are found whatever the casing, spacing or order of the two names, and replace each other', async () => {
    await setSkillPair('  GRANT   Writing ', 'writing GRANT applications', true)
    expect((await need('grant writing')).chosen).toEqual([WGA])
    await setSkillPair(WGA, 'Grant writing', false) // other order
    expect(await db.skillPairs.count()).toBe(1)
    const n = await need('Grant Writing')
    expect([n.chosen, n.close]).toEqual([[], []])
    await setSkillPair('Budgeting', ' budgeting ', true) // the same skill: nothing to remember
    expect(await db.skillPairs.count()).toBe(1)
  })

  test('a restored backup with two answers for one pair: the last wins, and the next answer replaces both', async () => {
    const data = sampleData()
    data.skillPairs = [{ id: 1, a: 'grant writing', b: 'writing grant applications', same: true }, { id: 2, a: 'grant writing', b: 'writing grant applications', same: false }]
    await replaceAll(parseBackup(JSON.stringify({ app: 'network-map', version: 1, exportedAt: new Date().toISOString(), data })))
    expect((await need('Grant writing')).chosen).toEqual([])
    await setSkillPair('Grant writing', WGA, true)
    expect(await db.skillPairs.toArray()).toMatchObject([{ a: 'grant writing', b: 'writing grant applications', same: true }])
  })

  test('answers go into a password-protected backup and come back', async () => {
    await setSkillPair('Accounting', 'Bookkeeping', true)
    const text = await (await createBackup(new Date(), 'made-up-password')).text()
    expect(text).not.toContain('bookkeeping')
    await replaceAll(emptyData())
    await replaceAll(parseBackup(await unlockBackup(text, 'made-up-password')))
    expect(await db.skillPairs.toArray()).toMatchObject([{ a: 'accounting', b: 'bookkeeping', same: true }])
  })

  test('an old backup made from the stage-0 table list (no skillPairs) restores', async () => {
    const data = { ...oldEmpty, skills: [{ id: 1, label: 'Carpentry', taxonomyRef: '', parentId: null }] }
    const parsed = parseBackup(JSON.stringify({ app: 'network-map', version: 1, exportedAt: '2025-01-01T00:00:00.000Z', data }))
    expect(parsed.skillPairs).toEqual([])
    await replaceAll(parsed)
    expect(await db.skillPairs.count()).toBe(0)
    expect(() => parseBackup(JSON.stringify({ app: 'network-map', version: 1, exportedAt: '2025-01-01T00:00:00.000Z', data: { ...data, skillPairs: {} } }))).toThrow('damaged')
    // null is read like a missing table (the `??` in parseBackup): harmless, nothing to restore.
    expect(parseBackup(JSON.stringify({ app: 'network-map', version: 1, exportedAt: '2025-01-01T00:00:00.000Z', data: { ...data, skillPairs: null } })).skillPairs).toEqual([])
  })

  test('two needs close to the same skill each get it; one need close to two skills gets both', async () => {
    const id = await saveTask({ description: 'A', kind: 'practical', needs: [{ label: 'Grant writing', similar: [] }, { label: 'Grant applications', similar: [] }, { label: 'Event photography', similar: [] }] })
    const [a, b, c] = (await getTask(id))!.needs
    expect(a.close.map((x) => x.label)).toEqual([WGA])
    expect(b.close.map((x) => x.label)).toEqual([WGA])
    expect(c.close.map((x) => x.label).sort()).toEqual(['Photography', 'Planning events'])
  })

  test('deleting a task keeps the answers given on it', async () => {
    const id = await saveTask({ description: 'A', kind: 'practical', needs: [{ label: 'Grant writing', similar: [] }] })
    await setSkillPair('Grant writing', WGA, false)
    await deleteTask(id)
    expect(await db.skillPairs.count()).toBe(1)
    expect((await need('Grant writing')).close).toEqual([])
  })

  // BUG (low): skill answers count as data, so once everything else has been deleted one by one the app is not "empty":
  // "Load sample people" then says the app already has data, and the guide treats the person as returning.
  // Steps: load sample people, answer "Yes, this counts" on a task, delete the task and every person and project.
  test('only skill answers left: the app counts as empty again', async () => {
    await replaceAll(emptyData())
    await setSkillPair('Grant writing', WGA, true)
    expect((await countData()).empty).toBe(true)
  })
})
