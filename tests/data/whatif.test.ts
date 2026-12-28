import { expect, test } from 'vitest'
import { whatIfLost, type MapData, type Person } from '../../src/data'

// Stage 3.2. Made-up people only.
const person = (id: number, circle: string, more: Partial<Person> = {}): Person => ({ id, name: `P${id} Test`, circle, relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more })
const people = [person(1, 'A'), person(2, 'A'), person(3, 'B'), person(4, 'B', { tie: 'strong' }), person(5, 'C'), person(6, 'C')]
const data = (links: [number, number][]) => ({ people, links }) as unknown as MapData

test('a bridge: the circles that come apart, everyone in them but the bridge, and the closest person over there as the step', () => {
  const w = whatIfLost(data([[1, 3], [1, 4]]), 1)!
  expect(w).toMatchObject({ home: 'A', others: ['B'], step: { id: 4, circle: 'B' } }) // the strong tie first
  expect(w.people.sort()).toEqual([2, 3, 4])
})

test('not a bridge (two people link the circles, or nobody at all): nothing', () => {
  expect(whatIfLost(data([[1, 3], [2, 4]]), 1)).toBeNull()
  expect(whatIfLost(data([]), 1)).toBeNull()
  expect(whatIfLost(data([[1, 3]]), 99)).toBeNull()
})

test('the step is someone still in touch before a closer one not seen for a year', () => {
  const quiet = [...people.slice(0, 3), person(4, 'B', { tie: 'strong', lastContact: '2020-01-01' }), ...people.slice(4)]
  expect(whatIfLost({ people: quiet, links: [[1, 3], [1, 4]] } as unknown as MapData, 1)!.step!.id).toBe(3)
})
