import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { contactHref, createBackup, db, deletePerson, emptyData, findBridges, getPerson, isDormant, loadMap, parseBackup, renameCircle, replaceAll, setCircle, circlesOf, sampleData, savePerson, type MapData, type PersonEdit } from '../../src/data'

beforeEach(() => replaceAll(emptyData()))
const edit = (p: Partial<PersonEdit> = {}): PersonEdit => ({ name: 'Ana Test', circle: 'HQ', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], notes: '', skills: [], knowsByHand: [], ...p })

test('add, change and read a person', async () => {
  const bo = await savePerson(null, edit({ name: 'Bo Test' }))
  const ana = await savePerson(null, edit({ name: ' Ana Test ', knowsByHand: [bo, bo, 999], contacts: [{ kind: 'phone', value: ' 1 ' }, { kind: 'email', value: ' ' }], skills: [{ label: 'Budgeting', level: 1, example: '' }, { label: ' budgeting', level: 4, example: '' }, { label: ' ', level: 2, example: '' }] }))
  expect(await getPerson(ana)).toMatchObject({ person: { name: 'Ana Test', visibility: 'private', contacts: [{ kind: 'phone', value: '1' }] }, skills: [{ label: 'Budgeting', level: 1 }], knows: [bo], knowsByHand: [bo] })
  expect((await getPerson(bo))!.knowsByHand).toEqual([ana])

  await savePerson(ana, edit({ skills: [{ label: 'Singing', level: 3, example: 'Choir' }], knowsByHand: [] }))
  expect(await getPerson(ana)).toMatchObject({ skills: [{ label: 'Singing', level: 3, example: 'Choir' }], knows: [], person: { contacts: [] } })
  expect((await db.skills.toArray()).map((s) => s.label)).toEqual(['Singing']) // unused names do not stay behind
  await savePerson(ana, edit({ skills: [{ label: 'Singing', level: 3, example: 'Choir' }] })) // nothing changed is not an error
  await expect(savePerson(12345, edit({ skills: [{ label: 'Ghost', level: 1, example: '' }] }))).rejects.toThrow()
  expect(await db.skills.filter((s) => s.label === 'Ghost').count()).toBe(0)
})

test('deleting a person leaves a backup that can be restored', async () => {
  const data = sampleData()
  data.tasks.push({ id: 1, description: 'x', date: '2026-01-01', status: 'open', kind: 'practical', skillIds: [1], similar: [[1, 2]] })
  data.taskMatches.push({ id: 1, taskId: 1, skillId: 1, personId: 1 })
  data.asks.push({ id: 1, taskId: 1, personId: 1, skillId: 1, size: 'advice', message: '', dateSent: '2026-01-01', outcome: null, thanked: false, contactBefore: null, referralPersonId: null }, { id: 2, taskId: 1, personId: 2, skillId: 1, size: 'advice', message: '', dateSent: '2026-01-01', outcome: null, thanked: false, contactBefore: null, referralPersonId: 1 })
  data.nudges.push({ id: 1, type: 'introduce', personIds: [1, 2], reason: '', dateShown: '', actedOn: false })
  data.projects.forEach((p) => { p.rawText = 'Lena Berg was here' })
  await replaceAll(data)
  await deletePerson(1)
  const back = parseBackup(await (await createBackup()).text())
  expect(back.people).toHaveLength(59)
  expect(back.asks).toHaveLength(1)
  expect(back.projects.map((p) => p.rawText !== '')).toEqual([false, true, false, true, true]) // only the projects Lena was in
})

test('people from one project know each other; renaming moves the whole circle', async () => {
  await replaceAll(sampleData())
  await db.connections.clear()
  const { links } = await loadMap()
  expect(links).toHaveLength(40) // five projects with five people each, two of them the same five people
  await renameCircle('choir', 'Singers')
  expect(await db.people.filter((p) => p.circle === 'Singers').count()).toBe(6)
})

test('the sample has two bridges: Lena between the office and the harbour, Ned between town and the choir', async () => {
  await replaceAll(sampleData())
  const ned = (await db.people.toArray()).find((p) => p.name === 'Ned Forge')!.id
  expect([...findBridges(await loadMap())]).toEqual([[1, ['harbour project']], [ned, ['choir']]])
})
test('bridges: several separate links between two circles means nobody is the only link', () => {
  const people = ['A', 'A', 'B', 'B', 'C', ''].map((circle, i) => ({ id: i + 1, circle })) as MapData['people']
  expect([...findBridges({ people, links: [[1, 3], [2, 4]] })]).toEqual([])
  expect([...findBridges({ people, links: [[1, 3], [1, 4], [1, 5], [2, 6]] })]).toEqual([[1, ['b']]])
  expect([...findBridges({ people, links: [[1, 3]] }).keys()]).toEqual([1, 3])
})

test('dormant after a year', () => {
  const now = new Date('2026-12-21T12:00:00Z')
  expect(['', '2025-12-22', '2025-12-21', '2020-01-01'].map((lastContact) => isDormant({ lastContact }, now))).toEqual([false, false, true, true])
})

test('contact details open only as phone, email or web link', () => {
  const href = (kind: 'phone' | 'email' | 'link', value: string) => contactHref({ kind, value })
  expect(href('phone', '+358 (0)40 123-4567')).toBe('tel:+358401234567')
  expect(href('phone', '040/123 4567')).toBe('tel:0401234567')
  for (const odd of ['*21*0401234567#', '040 123 4567 / 050 123 4567']) expect(href('phone', odd), odd).toBe(null)
  expect(href('phone', 'ask Bo')).toBe(null)
  expect(href('email', 'ana@example.com')).toBe('mailto:ana@example.com')
  expect(href('email', 'ana@example.com?bcc=x@example.com')).toBe(null)
  expect(href('email', 'a@example.com?subject=x')).toBe('mailto:a@example.com%3Fsubject%3Dx')
  expect(href('link', 'linkedin.com/in/ana')).toBe('https://linkedin.com/in/ana')
  expect(href('link', 'example.com:8080/x')).toBe('https://example.com:8080/x')
  expect(href('link', 'http://example.com')).toBe('http://example.com/')
  for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'java\nscript:alert(1)', 'data:text/html,x', 'file:///etc', 'sms:1', '']) expect(href('link', bad), bad).toBe(null)
})

test('someone in two circles is a bridge between them', async () => {
  const p = (id: number, circle: string, otherCircles?: string[]) => ({ id, name: `P${id}`, circle, otherCircles } as never)
  const people = [p(1, 'A'), p(2, 'A'), p(3, 'B'), p(4, 'B'), p(5, 'A', ['b', 'C', 'a'])]
  expect(circlesOf(people[4] as never)).toEqual(['a', 'b', 'c'])
  expect(findBridges({ people, links: [] }).get(5)).toEqual(['b']) // C has only them, so it links nothing
})
test('moving someone to one of their other circles drops it from the others, and keeps the rest', async () => {
  const id = await db.people.add({ name: 'Ava', circle: 'A', otherCircles: ['B', 'C'], relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private' } as never)
  await setCircle(id, 'B')
  expect(await db.people.get(id)).toMatchObject({ circle: 'B', otherCircles: ['C'] })
  await setCircle(id, 'A', ['B', 'C']) // Undo
  expect(await db.people.get(id)).toMatchObject({ circle: 'A', otherCircles: ['B', 'C'] })
  await renameCircle('c', 'A') // merging into the home circle
  expect(await db.people.get(id)).toMatchObject({ circle: 'A', otherCircles: ['B'] })
})
