import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { emptyData, replaceAll, timeline, type Project } from '../../src/data'

// Stage 3.3. Made-up projects only.
const project = (id: number, start: string, end = ''): Project => ({ id, name: `Pr${id}`, description: '', start, end, source: 'typed', rawText: '', visibility: 'private' })
const member = (id: number, projectId: number, personId: number) => ({ id, projectId, personId, role: '', skillIds: [], example: '', confirmedByUser: true })
beforeEach(() => replaceAll({ ...emptyData(), projects: [project(1, '2025-06-10'), project(2, '', '2024-02-01'), project(3, '2025-06-01'), project(4, '', 'spring')],
  projectMembers: [member(1, 1, 1), member(2, 2, 2), member(3, 3, 1), member(4, 3, 3), member(5, 4, 4)] }))

test('one step per month, oldest first, with everyone from a project by then; undated projects are counted, not placed', async () => {
  const { steps, undated } = await timeline()
  expect(undated).toBe(1)
  expect(steps.map((s) => s.month)).toEqual(['2024-02', '2025-06']) // a project with only an end date counts from its end
  expect(steps[0]).toMatchObject({ projects: 1, newest: ['Pr2'], people: [2] })
  expect(steps[1].projects).toBe(3)
  expect(steps[1].newest.sort()).toEqual(['Pr1', 'Pr3'])
  expect(steps[1].people.sort()).toEqual([1, 2, 3]) // person 4 is only in the undated project
})

test('a month that does not exist, as from a broken backup, is left out like a missing date', async () => {
  await replaceAll({ ...emptyData(), projects: [project(1, '2025-13-01'), project(2, '2025-12-01')], projectMembers: [] })
  const { steps, undated } = await timeline()
  expect(steps.map((s) => s.month)).toEqual(['2025-12'])
  expect(undated).toBe(1)
})
