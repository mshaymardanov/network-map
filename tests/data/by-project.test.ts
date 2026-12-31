import { expect, test } from 'vitest'
import { groupByProject, type Project, type ProjectMember } from '../../src/data'

// Grouping the map by project, worked out from project members. Made-up data only.
const project = (id: number, start: string): Project => ({ id, name: `P${id}`, description: '', start, end: '', source: 'typed', rawText: '', visibility: 'private' })
let n = 0
const member = (projectId: number, personId: number): ProjectMember => ({ id: ++n, projectId, personId, role: '', example: '', skillIds: [], confirmedByUser: true })

test('each person once, in the latest shared project, with the count of projects together and the other projects', () => {
  const projects = [project(1, '2020-01'), project(2, '2023-05'), project(3, '2025-02'), project(4, '')]
  const members = [member(1, 10), member(2, 10), member(3, 10), member(1, 11), member(4, 11), member(2, 12), member(2, 12)]
  const g = groupByProject(projects, members)
  expect(g.people.get(10)).toMatchObject({ home: 3, others: [2, 1], count: 3 })
  expect(g.people.get(11)).toMatchObject({ home: 1, others: [4], count: 2 }) // undated counts as oldest
  expect(g.people.get(12)).toMatchObject({ home: 2, others: [], count: 1 }) // listed twice in one project: one project
  expect([...g.named]).toEqual([10])
  expect(g.circles.map((p) => p.id)).toEqual([3, 2, 1, 4])
})

test('past the newest projects, older ones are grouped as earlier; at most five repeat partners are named, most projects first, then latest', () => {
  const projects = Array.from({ length: 16 }, (_, i) => project(i + 1, `20${10 + i}-01`)) // P16 is the latest
  const members = [member(1, 1), member(2, 1), member(16, 2), member(15, 2), member(14, 2)]
  for (let p = 3; p <= 9; p++) for (const pr of [16, 15, 14, 13].slice(0, p === 3 ? 4 : 3)) members.push(member(pr - (p % 2), p))
  const g = groupByProject(projects, members, 12)
  expect(g.circles).toHaveLength(12); expect(g.earlier).toBe(true)
  expect(g.people.get(1)).toMatchObject({ home: 'earlier', others: [], count: 2 }) // both projects are old: one place, no line to itself
  expect(g.named.size).toBe(5)
  expect([...g.named][0]).toBe(3) // four projects
  expect([...g.named]).not.toContain(1)
})
