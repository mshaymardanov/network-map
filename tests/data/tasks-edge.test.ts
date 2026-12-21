import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { countData, createBackup, db, deletePerson, deleteTask, emptyData, getTask, parseBackup, readAll, replaceAll, savePerson, saveProjects, saveTask, updateTask, type PersonEdit } from '../../src/data'

// Made-up people only.
const now = new Date('2026-12-21T12:00:00')
beforeEach(() => replaceAll(emptyData()))
const add = (name: string, skills: [string, 1 | 2 | 3 | 4][], p: Partial<PersonEdit> = {}) =>
  savePerson(null, { name, circle: '', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '2026-12-01', tie: 'weak', contacts: [], notes: '', knowsByHand: [], ...p, skills: skills.map(([label, level]) => ({ label, level, example: '' })) })
const need = (label: string, similar: string[] = []) => ({ label, similar })
const names = (m: { person: { name: string } }[]) => m.map((x) => x.person.name)

test('ten skills, other capitals and spaces: each finds its own person', async () => {
  for (let i = 0; i < 10; i++) await add(`P${i}`, [[`Skill  Number ${i}`, 2]])
  const id = await saveTask({ description: 'x', kind: 'practical', needs: Array.from({ length: 10 }, (_, i) => need(` sKILL number   ${i} `)) })
  const { needs } = (await getTask(id, now))!
  expect(needs.map((n) => names(n.matches))).toEqual(Array.from({ length: 10 }, (_, i) => [`P${i}`]))
  expect(await db.skills.count()).toBe(10)
})

test('several similar skills: one row per person, with the best level; changed and deleted people follow', async () => {
  const bo = await add('Bo', [['Drawing', 1], ['Painting', 4]])
  const id = await saveTask({ description: 'x', kind: 'practical', needs: [need('Design', ['Drawing', 'Painting'])] })
  expect((await getTask(id, now))!.needs[0].matches).toMatchObject([{ level: 4, via: 'Painting' }])
  await deletePerson(bo)
  expect((await getTask(id, now))!.needs[0]).toMatchObject({ matches: [], dormant: [], mayKnow: [] })
})

test('changing a task deleted in another tab does not bring it back', async () => {
  const id = await saveTask({ description: 'x', kind: 'practical', needs: [need('A')] })
  await deleteTask(id)
  await updateTask(id, { status: 'done' })
  expect(await getTask(id)).toBeUndefined()
})

test('backup and restore keep tasks exactly', async () => {
  await add('Ana', [['Design', 2], ['Drawing', 3]])
  const id = await saveTask({ description: 'Poster\nfor the choir', kind: 'support', needs: [need('Design', ['Drawing']), need('Printing')] })
  await updateTask(id, { status: 'done' })
  const before = await readAll(), shown = await getTask(id, now), file = await (await createBackup()).text()
  await replaceAll(emptyData())
  await replaceAll(parseBackup(file))
  expect(await readAll()).toEqual(before)
  expect(await getTask(id, now)).toEqual(shown)
})

test('information: someone from a project without an end date gets the head start the screen promises', async () => {
  await saveProjects([{ name: 'Fair', description: '', start: '2026-10-01', end: '', source: 'typed', rawText: '', people: [{ existingId: null, name: 'Weak', circle: '', relationshipType: 'work', role: '', example: '', contacts: [], skills: [{ label: 'News', level: 2, example: '' }] }] }])
  await add('Close', [['News', 2]], { tie: 'strong' })
  const id = await saveTask({ description: 'x', kind: 'information', needs: [need('News')] })
  expect(names((await getTask(id, now))!.needs[0].matches)).toEqual(['Weak', 'Close'])
})
test('information: the head start also counts among people not seen for a year', async () => {
  await add('Close', [['News', 2]], { tie: 'strong', lastContact: '2024-01-01' })
  await add('Weak', [['News', 2]], { lastContact: '2024-01-01' })
  const id = await saveTask({ description: 'x', kind: 'information', needs: [need('News')] })
  expect(names((await getTask(id, now))!.needs[0].dormant)).toEqual(['Weak', 'Close'])
})
test('deleting the only task leaves an empty app, so sample people can be loaded', async () => {
  await deleteTask(await saveTask({ description: 'x', kind: 'practical', needs: [need('Beekeeping')] }))
  expect((await countData()).empty).toBe(true)
})
