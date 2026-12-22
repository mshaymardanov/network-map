import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { closenessOf, db, emptyData, localDay, parseBackup, reaches, replaceAll, savePerson, tieFrom, tieRatings, type PersonEdit } from '../../src/data'
import { toDrafts } from '../../src/ai/readProject'

// Made-up people only.
beforeEach(() => replaceAll(emptyData()))
const row = (id: number, more: Record<string, unknown> = {}) => ({ id, name: `Pat Test${id}`, circle: 'Alpha', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more })
const file = (people: unknown[]) => JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData(), people } })
const edit = (p: Partial<PersonEdit> = {}): PersonEdit => ({ name: 'Ana Test', circle: 'HQ', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], notes: '', skills: [], knowsByHand: [], ...p })

test('old strong / weak become starting ratings; own ratings win; closeness and the label follow', () => {
  expect(tieRatings({ tie: 'strong' })).toEqual({ time: 4, emotion: 4, trust: 3, help: 3 })
  expect(closenessOf({ tie: 'strong' })).toBe(3.5)
  expect(tieFrom(closenessOf({ tie: 'strong' }))).toBe('strong')
  expect(tieFrom(closenessOf({ tie: 'weak' }))).toBe('weak')
  expect(closenessOf({ tie: 'strong', tieSides: { time: 1, emotion: 1 } })).toBe(2)
})

test('saving ratings sets closeness and the strong / weak label', async () => {
  const id = await savePerson(null, edit({ tieSides: { time: 5, emotion: 5, trust: 4, help: 4 } }))
  expect(await db.people.get(id)).toMatchObject({ closeness: 4.5, tie: 'strong' })
  await savePerson(id, edit({ tie: 'strong', tieSides: { time: 1, emotion: 2, trust: 2, help: 1 } }))
  expect(await db.people.get(id)).toMatchObject({ closeness: 1.5, tie: 'weak' })
})

test('the date of "working on" changes only when the text does', async () => {
  const id = await savePerson(null, edit({ need: ' Moving house ' }))
  expect(await db.people.get(id)).toMatchObject({ need: 'Moving house', needDate: localDay() })
  await db.people.update(id, { needDate: '2020-01-01' })
  await savePerson(id, edit({ need: 'Moving house' }))
  expect((await db.people.get(id))!.needDate).toBe('2020-01-01')
  await savePerson(id, edit({ need: '' }))
  expect(await db.people.get(id)).toMatchObject({ need: '', needDate: '' })
})

test('reach and introductions are tidied, and match a field by shared words', async () => {
  const id = await savePerson(null, edit({ reach: [' Publishing', 'publishing', ''], introduce: ['Newspaper editors'] }))
  const p = (await db.people.get(id))!
  expect(p).toMatchObject({ reach: ['Publishing'], introduce: ['Newspaper editors'] })
  expect(reaches(p, 'Book publishing')).toBe(true)
  expect(reaches(p, 'Editing a newspaper')).toBe(true)
  expect(reaches(p, 'Plumbing')).toBe(false)
})

test('backups: new fields restore when right, are refused when wrong, and may be missing', () => {
  const good = { tieSides: { time: 3 }, closeness: 3, reach: ['Health'], influence: 2, introduce: ['A nurse'], need: 'x', needDate: '2026-01-02' }
  expect(parseBackup(file([row(1, good)])).people[0]).toMatchObject(good)
  for (const bad of [{ tieSides: { time: 6 } }, { tieSides: { mood: 3 } }, { closeness: 9 }, { influence: 0 }, { reach: 'Health' }, { introduce: [2] }, { need: 3 }, { needDate: 'soon' }])
    expect(() => parseBackup(file([row(1, bad)])), JSON.stringify(bad)).toThrow()
  expect(parseBackup(file([row(1)])).people[0]).not.toHaveProperty('tieSides')
})

test("Claude's closeness guess keeps only ratings 1 to 5", () => {
  const [p] = toDrafts({ projects: [{ name: 'P', people: [{ name: 'Ana Test', closeness: { time: 4, emotion: 0, trust: 9, help: 'x' } }] }] })[0].people
  expect(p.tieSides).toEqual({ time: 4 })
})
