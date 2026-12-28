import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { asksTo, emptyData, offerIdea, replaceAll, updateAsk, type Person } from '../../src/data'

// Stage 3.1 "Before you meet". Made-up people only.
const person = (id: number, more: Partial<Person> = {}): Person => ({ id, name: `P${id} Test`, circle: 'A', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more })
const ask = (id: number, personId: number, dateSent: string, outcome: 'helped' | null, thanked = false) => ({ id, taskId: 1, personId, skillId: 1, size: 'advice' as const, message: 'm', dateSent, outcome, thanked, contactBefore: null, referralPersonId: null })
beforeEach(() => replaceAll({ ...emptyData(), people: [person(1), person(2)], skills: [{ id: 1, label: 'Budgeting', taxonomyRef: '', parentId: null }],
  tasks: [{ id: 1, description: 'Plan a fair', date: '2026-01-01', status: 'open', kind: 'practical', skillIds: [1], similar: [] }],
  asks: [ask(1, 1, '2026-02-01', 'helped'), ask(2, 1, '2026-05-01', null), ask(3, 2, '2026-03-01', 'helped', true)] }))

test('asks to one person, newest first, with the task and skill', async () => {
  const list = await asksTo(1)
  expect(list.map((a) => a.ask.id)).toEqual([2, 1])
  expect(list[0]).toMatchObject({ task: 'Plan a fair', skill: 'Budgeting' })
  expect(await asksTo(9)).toEqual([])
})

test('one thing to bring: a thank-you owed first, then what they work on, then the latest project, then a question', async () => {
  const p = person(1, { need: '  A new shop  ' }), projects = [{ name: 'Fair' }]
  expect(offerIdea(p, await asksTo(1), projects)).toEqual({ kind: 'thank', skill: 'Budgeting' })
  await updateAsk(1, { thanked: true })
  expect(offerIdea(p, await asksTo(1), projects)).toEqual({ kind: 'need', need: 'A new shop' })
  expect(offerIdea(person(1), await asksTo(1), projects)).toEqual({ kind: 'project', name: 'Fair' })
  expect(offerIdea(person(1, { need: ' ' }), [], [])).toEqual({ kind: 'ask' })
})
