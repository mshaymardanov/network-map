import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { closeWording, createBackup, db, deleteTask, emptyData, getTask, parseBackup, replaceAll, sampleData, saveTask, setSkillPair } from '../../src/data'

beforeEach(() => replaceAll(sampleData()))
const need = async (label: string) => (await getTask(await saveTask({ description: 'A task', kind: 'practical', needs: [{ label, similar: [] }] })))!.needs[0]

test('close wording ignores general words', () => {
  for (const s of ['grant writing', 'Grant applications', 'writing grants', 'Applying for a grant']) expect(closeWording(s, 'Writing grant applications'), s).toBe(true)
  for (const s of ['Carpentry', 'Writing songs', 'Writing', 'Planning']) expect(closeWording(s, 'Writing grant applications'), s).toBe(false)
  expect(closeWording('Event planning', 'Planning events')).toBe(true)
  expect(closeWording('Accounting', 'Bookkeeping')).toBe(false)
})

test('close matches show the five grant writers until answered, and Carpentry finds no grant writer', async () => {
  for (const label of ['grant writing', 'Grant applications', 'writing grants']) {
    const n = await need(label)
    expect(n.matches).toHaveLength(0)
    expect(n.close.map((c) => [c.label, c.people.length])).toEqual([['Writing grant applications', 5]])
    expect(n.mayKnow).toEqual([]) // people who have it are shown, so no "may know someone"
  }
  expect((await need('Carpentry')).close).toEqual([])
  expect((await need('Writing songs')).close).toEqual([])
})

test('yes, no and a hand-picked skill are remembered by name, also after the task is deleted', async () => {
  const first = await saveTask({ description: 'A', kind: 'practical', needs: [{ label: 'Grant writing', similar: [] }] })
  await setSkillPair('grant writing', 'Writing grant applications', true)
  let n = (await getTask(first))!.needs[0]
  expect(n.close).toEqual([])
  expect(n.matches.length + n.dormant.length).toBe(5)
  expect(n.chosen).toEqual(['Writing grant applications'])
  await deleteTask(first)
  n = await need('GRANT  writing')
  expect(n.matches.length + n.dormant.length).toBe(5)

  await setSkillPair('Grant writing', 'Writing grant applications', false)
  n = await need('Grant writing')
  expect([n.matches.length, n.dormant.length, n.close.length]).toEqual([0, 0, 0])
  expect(await db.skillPairs.count()).toBe(1) // the answer was replaced, not added

  // No shared words: picked by hand.
  await setSkillPair('Accounting', 'Bookkeeping', true)
  n = await need('Accounting')
  expect(n.matches.length + n.dormant.length).toBeGreaterThan(0)
  expect(n.chosen).toEqual(['Bookkeeping'])
})

test('a no beats what Claude suggested', async () => {
  const id = await saveTask({ description: 'A', kind: 'practical', needs: [{ label: 'Grant writing', similar: ['Writing grant applications'] }] })
  expect((await getTask(id))!.needs[0].chosen).toEqual(['Writing grant applications'])
  await setSkillPair('Grant writing', 'Writing grant applications', false)
  expect((await getTask(id))!.needs[0].chosen).toEqual([])
})

test('answers are in the backup, and a backup without them still restores', async () => {
  await setSkillPair('Accounting', 'Bookkeeping', true)
  const text = await (await createBackup()).text()
  await replaceAll(emptyData())
  await replaceAll(parseBackup(text))
  expect(await db.skillPairs.toArray()).toMatchObject([{ a: 'accounting', b: 'bookkeeping', same: true }])
  const old = JSON.parse(text)
  delete old.data.skillPairs
  expect(parseBackup(JSON.stringify(old)).skillPairs).toEqual([])
  expect(() => parseBackup(JSON.stringify({ ...old, data: { ...old.data, skillPairs: [{ id: 1, a: 'x', b: 'y', same: 'yes' }] } }))).toThrow('damaged')
})
