import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { readList } from '../../src/ai'
import { db, emptyData, firstName, personKey, replaceAll, saveProjects } from '../../src/data'

// "Read as a list (no AI)". Made-up names only.
beforeEach(() => replaceAll(emptyData()))

test('the example: first line project and years, then name, organisation, what they did', () => {
  const p = readList('Green Skills, 2021-2023\nAna Costa, Porto, budget and final report\nBen Ozols, Riga, external evaluation\n')!
  expect(p).toMatchObject({ name: 'Green Skills', start: '2021-01-01', end: '2023-12-31', source: 'pasted' })
  expect(p.people.map((x) => [x.name, x.circle, x.role, x.skills.length, x.contacts.length])).toEqual([['Ana Costa', 'Porto', 'budget and final report', 0, 0], ['Ben Ozols', 'Riga', 'external evaluation', 0, 0]])
})

test('semicolons and tabs from a table work; a header row is skipped; one year or none is fine', () => {
  expect(readList('Blue Paths; 2024\nName;Organisation;Role\nCy Madeup; Hill College; venue')).toMatchObject({ name: 'Blue Paths', start: '2024-01-01', end: '', people: [{ name: 'Cy Madeup', circle: 'Hill College', role: 'venue' }] })
  expect(readList('Red Steps\t2019–2020\nDi Test\tLake Studio\tmentoring, coaching')).toMatchObject({ start: '2019-01-01', end: '2020-12-31', people: [{ name: 'Di Test', role: 'mentoring, coaching' }] })
  expect(readList('Just a name\nEd Fiction')).toMatchObject({ name: 'Just a name', start: '', people: [{ name: 'Ed Fiction', circle: '', role: '' }] })
})

test('emails, phone numbers and links are taken out first and never saved', async () => {
  const text = 'Green Skills, 2021-2023\nAna Costa, ana.costa@example.org, Porto, budget\nBen Ozols, +371 2000 0000, Riga, www.example.lv, evaluation'
  const p = readList(text)!
  expect(p.people.map((x) => [x.name, x.circle, x.role])).toEqual([['Ana Costa', 'Porto', 'budget'], ['Ben Ozols', 'Riga', 'evaluation']])
  expect(p.rawText).not.toMatch(/@|example|2000/)
  await saveProjects([p])
  const all = JSON.stringify([await db.people.toArray(), await db.projects.toArray(), await db.projectMembers.toArray()])
  expect(all).not.toMatch(/@|example\.|2000 0000/)
})

test('what cannot be read gives null, so the text is kept', () => {
  expect(readList('')).toBeNull()
  expect(readList('Only a project line')).toBeNull()
  expect(readList('\n\n  \n')).toBeNull()
})

test('titles are ignored for the same person and for the first name, and the name is kept as typed', async () => {
  expect(personKey('Dr. Piotr Zielny')).toBe(personKey('piotr  zielny'))
  expect(personKey('Prof Mrs Ana Costa')).toBe(personKey('Ana Costa'))
  expect(firstName('Dr. Piotr Zielny')).toBe('Piotr')
  expect(firstName('Ms Ana')).toBe('Ana')
  expect(firstName('Dr')).toBe('Dr') // a name that is only a title stays
  expect(firstName('Drew Fiction')).toBe('Drew')
  await saveProjects([readList('One, 2020\nDr. Piotr Zielny, Hill College, evaluation')!, readList('Two, 2022\nPiotr Zielny, Hill College, budget')!])
  const people = await db.people.toArray()
  expect(people.map((p) => p.name)).toEqual(['Dr. Piotr Zielny'])
  expect(await db.projectMembers.count()).toBe(2)
})
