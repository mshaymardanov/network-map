import { beforeEach, expect, test, vi } from 'vitest'
import { getSettings, reviewIsDue, reviewLater, reviewList, reviewStarted, saveSettings, type Person } from '../../src/data'

// Stage 3.4. Made-up people only.
const now = new Date('2026-12-29T12:00:00')
const person = (id: number, more: Partial<Person> = {}): Person => ({ id, name: `P${id} Test`, circle: 'A', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '2026-12-01', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more })
const store = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) })
beforeEach(() => store.clear())

test('out of date: no contact for a year, an unknown date, or an old "working on"; oldest first, at most ten', () => {
  const people = [person(1), person(2, { lastContact: '2024-03-01' }), person(3, { lastContact: '' }), person(4, { need: 'A shop', needDate: '2026-03-01' }), person(5, { need: 'New', needDate: '2026-12-01' })]
  expect(reviewList(people, now).map((p) => p.id)).toEqual([3, 2, 4])
  expect(reviewList(Array.from({ length: 30 }, (_, i) => person(i + 1, { lastContact: '' })), now)).toHaveLength(10)
})

test('due every three months: the first look starts the clock, Later waits a week, starting resets it', () => {
  const people = [person(1, { lastContact: '' })]
  expect(reviewIsDue(people, now)).toBe(false)
  expect(getSettings().lastReview).toBe('2026-12-29')
  saveSettings({ lastReview: '2026-09-01' })
  expect(reviewIsDue(people, now)).toBe(true)
  expect(reviewIsDue([person(1)], now)).toBe(false) // nobody out of date
  reviewLater(now)
  expect(reviewIsDue(people, now)).toBe(false)
  expect(reviewIsDue(people, new Date('2027-01-06T12:00:00'))).toBe(true)
  reviewStarted(now)
  expect(reviewIsDue(people, new Date('2027-03-01T12:00:00'))).toBe(false)
  expect(reviewIsDue(people, new Date('2027-03-31T12:00:00'))).toBe(true)
})
