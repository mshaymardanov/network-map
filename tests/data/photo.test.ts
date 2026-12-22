import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { createBackup, emptyData, getPerson, isPhoto, MAX_PHOTO, parseBackup, readAll, replaceAll, sampleData, savePerson, type PersonEdit } from '../../src/data'

beforeEach(() => replaceAll(emptyData()))
const photo = 'data:image/jpeg;base64,/9j/' + 'A'.repeat(400)
const edit = (p: Partial<PersonEdit> = {}): PersonEdit => ({ name: 'Ana Test', circle: '', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], notes: '', skills: [], knowsByHand: [], ...p })
const withPhoto = (value: unknown) => { const d = sampleData(); (d.people[0] as unknown as Record<string, unknown>).photo = value; return JSON.stringify({ app: 'network-map', version: 1, data: d }) }

test('a photo is saved, goes into the backup, comes back, and can be removed', async () => {
  const id = await savePerson(null, edit({ photo }))
  expect((await getPerson(id))!.person.photo).toBe(photo)
  const text = await (await createBackup()).text()
  await replaceAll(emptyData()); await replaceAll(parseBackup(text))
  expect((await getPerson(id))!.person.photo).toBe(photo)
  await savePerson(id, edit({ photo: '' }))
  expect((await getPerson(id))!.person.photo).toBe('')
  await replaceAll(parseBackup(await (await createBackup()).text())) // a removed photo is still a good backup
})

test('older backups without photos still restore', async () => {
  await replaceAll(sampleData())
  const before = await readAll()
  await replaceAll(parseBackup(JSON.stringify({ app: 'network-map', version: 1, data: sampleData() })))
  expect(await readAll()).toEqual(before)
  expect(before.people.every((p) => !('photo' in p))).toBe(true)
})

test('a backup can only bring in a small JPEG made like the app makes them', () => {
  expect(parseBackup(withPhoto(photo)).people[0].photo).toBe(photo)
  for (const bad of ['data:image/svg+xml;base64,PHN2Zz4=', 'data:image/png;base64,AAAA', 'data:image/jpeg;base64,' + 'A'.repeat(400), 'javascript:alert(1)', 'https://example.com/a.jpg', 'data:image/jpeg;base64,AA"><script>', 'data:image/jpeg;base64,' + 'A'.repeat(MAX_PHOTO), 12, null])
    expect(() => parseBackup(withPhoto(bad)), String(bad).slice(0, 30)).toThrow()
  expect(isPhoto(photo)).toBe(true)
})
