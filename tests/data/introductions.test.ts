import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { answerIntroduction, answerPair, createBackup, db, deletePerson, emptyData, finishIntroduction, getIntroduction, listIntroductions, loadMap, parseBackup, replaceAll, startIntroduction, type Person } from '../../src/data'
import { emptyData as oldBackupData } from './fixtures'

// Made-up people only.
const now = new Date('2026-12-28T12:00:00')
const person = (id: number): Person => ({ id, name: `P${id} Test`, circle: id < 3 ? 'A' : 'B', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private' })
beforeEach(() => replaceAll({ ...emptyData(), people: [person(1), person(2), person(3)] }))

test('each is asked first; only two yeses let the introduction finish, and then they know each other', async () => {
  await answerPair(1, 3, 'no', now)
  const id = await startIntroduction(1, 3, 'Baking', now)
  expect(await startIntroduction(3, 1, 'other', now)).toBe(id) // the one under way, either way round
  expect((await listIntroductions(3)).map((x) => x.other.id)).toEqual([1])
  expect(await listIntroductions(2)).toEqual([])
  await answerIntroduction(id, 'a', 'yes')
  expect(await finishIntroduction(id, now)).toBe(false) // one yes is not enough
  await answerIntroduction(id, 'b', 'no')
  expect(await finishIntroduction(id, now)).toBe(false)
  expect(await listIntroductions(1)).toEqual([]) // a no ends it: no longer under way
  await answerIntroduction(id, 'b', 'yes')
  expect(await getIntroduction(id)).toMatchObject({ intro: { why: 'Baking', answerA: 'yes', answerB: 'yes', done: false, date: '2026-12-28' } })
  expect(await finishIntroduction(id, now)).toBe(true)
  expect((await loadMap()).links).toContainEqual([1, 3])
  expect(await db.pairAnswers.count()).toBe(0) // the old "no" is gone
  expect(await listIntroductions(1)).toEqual([])
  expect(await startIntroduction(1, 3, 'Baking', now)).not.toBe(id) // done: a new one may start
  await expect(startIntroduction(1, 9, '', now)).rejects.toThrow()
})

test('deleting either person removes the introduction; it goes into a backup, and an old backup still restores', async () => {
  const id = await startIntroduction(1, 2, '', now)
  await answerIntroduction(id, 'b', 'yes')
  const data = parseBackup(await (await createBackup()).text())
  expect(data.introductions).toMatchObject([{ a: 1, b: 2, why: '', answerA: null, answerB: 'yes', done: false }])
  expect(parseBackup(JSON.stringify({ app: 'network-map', version: 1, data: oldBackupData })).introductions).toEqual([])
  expect(() => parseBackup(JSON.stringify({ app: 'network-map', version: 1, data: { ...data, introductions: [{ ...data.introductions[0], b: 9 }] } }))).toThrow('damaged')
  await deletePerson(2)
  expect(await getIntroduction(id)).toBeNull()
  expect(await db.introductions.count()).toBe(0)
})
