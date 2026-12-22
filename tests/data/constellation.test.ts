import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { db, emptyData, parseBackup, renameCircle, replaceAll, savePerson, setCircle, setRelationship, type PersonEdit } from '../../src/data'

// Made-up people only.
beforeEach(() => replaceAll(emptyData()))
const row = (id: number, more: Record<string, unknown> = {}) => ({ id, name: `Pat Test${id}`, circle: 'Alpha', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more })
const file = (people: unknown[]) => JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData(), people } })
const edit = (p: Partial<PersonEdit> = {}): PersonEdit => ({ name: 'Ana Test', circle: 'HQ', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], notes: '', skills: [], knowsByHand: [], ...p })

test('an old backup without other circles or types still restores', () => {
  const back = parseBackup(file([row(1)]))
  expect(back.people[0]).not.toHaveProperty('otherCircles')
  expect(back.people[0]).not.toHaveProperty('otherTypes')
})

test('a backup with bad other circles or types is refused', () => {
  for (const bad of [{ otherCircles: 'Beta' }, { otherCircles: [1] }, { otherCircles: null }, { otherTypes: ['enemy'] }, { otherTypes: 'work' }])
    expect(() => parseBackup(file([row(1, bad)])), JSON.stringify(bad)).toThrow()
  expect(parseBackup(file([row(1, { otherCircles: ['Beta'], otherTypes: ['friends'] })])).people[0]).toMatchObject({ otherCircles: ['Beta'], otherTypes: ['friends'] })
})

test('saving tidies other circles and types: no blanks, repeats, home circle or main type', async () => {
  const id = await savePerson(null, edit({ circle: ' HQ ', otherCircles: ['hq', ' Choir', 'choir', ' ', 'Club'], otherTypes: ['work', 'friends', 'friends'] }))
  expect(await db.people.get(id)).toMatchObject({ circle: 'HQ', otherCircles: ['Choir', 'Club'], otherTypes: ['friends'] })
  await setRelationship(id, 'friends')
  expect(await db.people.get(id)).toMatchObject({ relationshipType: 'friends', otherTypes: [] })
})

test('setCircle on someone who is gone throws; on an old record without other circles it works', async () => {
  await expect(setCircle(999, 'X')).rejects.toThrow()
  await db.people.add(row(1) as never)
  await setCircle(1, 'Beta')
  expect(await db.people.get(1)).toMatchObject({ circle: 'Beta', otherCircles: [] })
})

test('renaming a circle renames it where it is someone\'s other circle too, whatever the case', async () => {
  await db.people.bulkAdd([row(1, { circle: 'Choir' }), row(2, { circle: 'Choir' }), row(3, { circle: 'Town', otherCircles: ['CHOIR '] })] as never)
  await renameCircle('choir', 'Singers')
  expect((await db.people.toArray()).map((p) => [p.circle, p.otherCircles ?? []])).toEqual([['Singers', []], ['Singers', []], ['Town', ['Singers']]])
  await renameCircle('Singers', 'town') // merge: someone already in Town loses the repeat
  expect((await db.people.get(3))!.otherCircles).toEqual([])
})

