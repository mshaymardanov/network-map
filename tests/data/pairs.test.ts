import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { answerPair, createBackup, db, deletePerson, emptyData, findBridges, listPairQuestions, loadMap, parseBackup, pickPairs, replaceAll, sampleData, type Person } from '../../src/data'
import { emptyData as oldBackupData } from './fixtures'

// Made-up people only.
const now = new Date('2026-12-27T12:00:00')
beforeEach(() => replaceAll(emptyData()))
const person = (id: number, circle: string, more: Partial<Person> = {}): Person => ({ id, name: `P${id}`, circle, relationshipType: 'work', contactFrequency: 'rarely', lastContact: '2026-12-01', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more })

test('pairs come from circles nothing links yet, unlinked circles first, likeliest pair first, each person once', () => {
  const people = [person(1, 'A'), person(2, 'A', { tie: 'strong' }), person(3, 'B'), person(4, 'B', { tie: 'strong' }), person(5, 'C'), person(6, 'C'), person(7, 'D', { lastContact: '2020-01-01' }), person(8, 'D', { lastContact: '2020-01-01' })]
  const qs = pickPairs({ people, links: [[1, 5]] }, [], now) // A and C are already linked
  expect(qs.map((q) => [q.a.id, q.b.id])).toEqual([[4, 2], [3, 5]]) // B (no links) first; both strong first; D has only dormant people
  expect(qs.every((q) => q.circles[0] !== q.circles[1])).toBe(true)
  expect(pickPairs({ people, links: [] }, [], now, 1)).toHaveLength(1)
  expect(pickPairs({ people, links: [[1, 99]] }, [], now)).toHaveLength(3) // a link to someone missing is ignored
})

test('a circle in common makes a pair likelier; "no" is never asked again, "not sure" only after 90 days', () => {
  const people = [person(1, 'A'), person(2, 'A'), person(3, 'B'), person(4, 'B', { otherCircles: ['A'] })]
  expect(pickPairs({ people, links: [] }, [], now).map((q) => [q.a.id, q.b.id])).toEqual([[1, 4]])
  const no = { a: 1, b: 4, answer: 'no' as const, date: '2020-01-01' }
  expect(pickPairs({ people, links: [] }, [no], now).map((q) => [q.a.id, q.b.id])).toEqual([[2, 4]])
  const unsure = (date: string) => [{ a: 4, b: 1, answer: 'unsure' as const, date }, { a: 2, b: 4, answer: 'no' as const, date }, { a: 1, b: 3, answer: 'no' as const, date }, { a: 2, b: 3, answer: 'no' as const, date }]
  expect(pickPairs({ people, links: [] }, unsure('2026-12-01'), now)).toEqual([])
  expect(pickPairs({ people, links: [] }, unsure('2026-09-01'), now).map((q) => [q.a.id, q.b.id])).toEqual([[1, 4]])
})

test('yes makes them a link and a bridge; no and not sure are stored, unknown is nothing; answers follow a deleted person', async () => {
  await replaceAll({ ...emptyData(), people: [person(1, 'A'), person(2, 'A'), person(3, 'B'), person(4, 'B')] })
  const first = (await listPairQuestions(now))[0]
  await answerPair(first.a.id, first.b.id, 'yes', now)
  expect(findBridges(await loadMap()).size).toBe(2)
  expect(await listPairQuestions(now)).toEqual([]) // the circles are linked now
  await db.connections.clear()
  await answerPair(1, 3, 'no', now); await answerPair(3, 1, 'unsure', now) // a new answer replaces the old one, either way round
  expect((await db.pairAnswers.toArray()).map((x) => [x.a, x.b, x.answer])).toEqual([[3, 1, 'unsure']])
  await answerPair(1, 3, 'yes', now)
  expect(await db.pairAnswers.count()).toBe(0)
  expect(await db.connections.count()).toBe(1)
  await answerPair(2, 4, 'no', now)
  await deletePerson(4)
  expect(await db.pairAnswers.count()).toBe(0)
})

test('answers go into a backup and come back; an old backup without them still restores', async () => {
  await replaceAll({ ...emptyData(), people: [person(1, 'A'), person(2, 'B')] })
  await answerPair(1, 2, 'no', now)
  const data = parseBackup(await (await createBackup()).text())
  expect(data.pairAnswers).toMatchObject([{ a: 1, b: 2, answer: 'no', date: '2026-12-27' }])
  expect(parseBackup(JSON.stringify({ app: 'network-map', version: 1, data: oldBackupData })).pairAnswers).toEqual([])
  expect(() => parseBackup(JSON.stringify({ app: 'network-map', version: 1, data: { ...data, pairAnswers: [{ id: 1, a: 1, b: 9, answer: 'no', date: '2026-12-27' }] } }))).toThrow('damaged')
  expect(() => parseBackup(JSON.stringify({ app: 'network-map', version: 1, data: { ...data, pairAnswers: [{ id: 1, a: 1, b: 2, answer: 'maybe', date: '2026-12-27' }] } }))).toThrow('damaged')
})

test('sample: five questions, each between circles no link joins, and quick with 300 people', async () => {
  await replaceAll(sampleData(now))
  const qs = await listPairQuestions(now)
  expect(qs).toHaveLength(5)
  expect(new Set(qs.flatMap((q) => [q.a.id, q.b.id])).size).toBe(10)
  const many = Array.from({ length: 300 }, (_, i) => person(i + 1, `C${i % 30}`))
  const start = performance.now()
  expect(pickPairs({ people: many, links: [] }, [], now)).toHaveLength(5)
  expect(performance.now() - start).toBeLessThan(200)
})
