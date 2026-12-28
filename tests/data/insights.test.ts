import { beforeEach, expect, test, vi } from 'vitest'
import { chooseInsight, closeInsight, findInsights, sampleData, type Insight, type Person } from '../../src/data'

// Made-up people only.
const now = new Date('2026-12-27T12:00:00')
const store = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) })
beforeEach(() => store.clear())
const person = (id: number, circle: string, more: Partial<Person> = {}): Person => ({ id, name: `P${id}`, circle, relationshipType: 'work', contactFrequency: 'rarely', lastContact: '2026-12-01', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more })
const old = { lastContact: '2025-01-01' }

test('the four kinds, each only from recorded facts', () => {
  const people = [person(1, 'A'), person(2, 'A'), person(3, 'B'), person(4, 'B'), person(5, 'C', old), person(6, 'C', old), person(7, 'C'), person(8, 'C', { lastContact: '' }), person(9, 'D'), person(10, 'D')]
  const skills = new Map([[2, ['Baking']], [7, ['Baking']], [8, ['Baking']]])
  const all = findInsights({ people, links: [[1, 3]] }, skills, [], now)
  expect(all.map((i) => i.kind)).toEqual(['ask', 'link', 'link', 'quiet', 'introduce']) // two of four circles unlinked: ask first
  const link = all.find((i) => i.kind === 'link') as Extract<Insight, { kind: 'link' }>
  expect([link.person.id, link.from, link.to, link.people]).toEqual([1, 'A', 'B', [1, 3]])
  expect(all.find((i) => i.kind === 'quiet')).toMatchObject({ circle: 'C', quiet: 2, of: 4, people: [5, 6] }) // an unknown date is not "not in touch"
  expect(all.find((i) => i.kind === 'introduce')).toMatchObject({ skill: 'Baking', people: [2, 7] })
  // No to the pair, or a link: no introduction. Too little unknown: no question.
  const fewer = findInsights({ people, links: [[1, 3], [3, 5], [2, 7], [2, 8], [9, 1]] }, skills, [], now)
  expect(fewer.map((i) => i.kind)).not.toContain('ask')
  expect(fewer.map((i) => i.kind)).not.toContain('introduce')
  expect(findInsights({ people, links: [[1, 3]] }, skills, [{ a: 7, b: 2, answer: 'no', date: '2026-12-01' }, { a: 2, b: 8, answer: 'no', date: '2026-12-01' }], now).map((i) => i.kind)).not.toContain('introduce')
  expect(findInsights({ people: [], links: [] }, new Map(), [], now)).toEqual([])
})

test('the sample has a bridge insight for Lena', () => {
  const d = sampleData(now)
  const all = findInsights({ people: d.people, links: d.connections.map((c) => [c.personA, c.personB] as [number, number]) }, new Map(), [], now)
  expect(all.some((i) => i.kind === 'link' && i.person.name === 'Lena Berg')).toBe(true)
})

test('one a day: the same all day, closed until tomorrow, the next day another kind, not one seen lately', () => {
  const ins = (kind: Insight['kind'], key: string) => ({ kind, key, people: [] }) as unknown as Insight
  const all = [ins('ask', 'a1'), ins('link', 'l1'), ins('link', 'l2'), ins('quiet', 'q1')]
  expect(chooseInsight(all, now)?.key).toBe('a1')
  expect(chooseInsight(all, new Date('2026-12-27T20:00:00'))?.key).toBe('a1')
  closeInsight(now)
  expect(chooseInsight(all, now)).toBeNull()
  expect(chooseInsight(all, new Date('2026-12-28T09:00:00'))?.key).toBe('l1') // not ask again
  expect(chooseInsight(all, new Date('2026-12-29T09:00:00'))?.key).toBe('q1') // another kind than link
  expect(chooseInsight(all, new Date('2026-12-30T09:00:00'))?.key).toBe('l2')
  expect(chooseInsight([], new Date('2026-12-31T09:00:00'))).toBeNull()
  expect(chooseInsight(all, new Date('2027-01-01T09:00:00'))?.key).toBe('a1') // all seen: round again
})
