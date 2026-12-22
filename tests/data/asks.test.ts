import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { countHelped, createBackup, db, deletePerson, deleteTask, emptyData, getPerson, getTask, listDueAsks, localDay, parseBackup, readAll, replaceAll, saveAsk, savePerson, saveTask, setSkillLevel, updateAsk } from '../../src/data'

beforeEach(() => replaceAll(emptyData()))
const add = (name: string, skill: string) => savePerson(null, { name, circle: '', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '2020-01-01', tie: 'weak', contacts: [], notes: '', knowsByHand: [], skills: [{ label: skill, level: 2, example: '' }] })
const later = (days: number) => { const d = new Date(); d.setDate(d.getDate() + days); return d }
async function setUp() {
  const ana = await add('Ana', 'Drawing')
  const taskId = await saveTask({ description: 'Poster', kind: 'practical', needs: [{ label: 'Design', similar: ['Drawing'] }] })
  const skillId = (await db.tasks.get(taskId))!.skillIds[0]
  return { ana, taskId, skillId, ask: { taskId, personId: ana, skillId, message: 'Hi' } }
}

test('copying again changes the same ask; after a week the app checks back', async () => {
  const { ana, taskId, ask } = await setUp()
  const id = await saveAsk(ask)
  expect(await saveAsk({ ...ask, message: 'Hi again' })).toBe(id)
  expect(await listDueAsks(later(6))).toEqual([])
  expect(await listDueAsks(later(7))).toEqual([{ id, taskId, name: 'Ana' }])
  expect((await getTask(taskId))!.asks).toMatchObject([{ ask: { message: 'Hi again' }, skill: 'Design', due: false, match: { via: 'Drawing', level: 2 } }])

  await updateAsk(id, { outcome: 'helped' }); await updateAsk(id, { thanked: true })
  expect([await countHelped(), await listDueAsks(later(30))]).toEqual([1, []])
  expect((await getPerson(ana))!.person.lastContact).toBe(localDay()) // an answer means you were in touch
  const { match } = (await getTask(taskId))!.asks[0]
  await setSkillLevel(ana, match!.skillId, 4)
  expect((await getPerson(ana))!.skills).toMatchObject([{ label: 'Drawing', level: 4 }])

  expect(await saveAsk(ask)).not.toBe(id) // answered, so this is a new ask
  await updateAsk(id, { outcome: 'declined' })
  expect(await db.asks.get(id)).toMatchObject({ outcome: 'declined', thanked: false })
  const before = await readAll()
  expect(parseBackup(await (await createBackup()).text())).toEqual(before)
})

test('no ask is left pointing at a deleted task or person', async () => {
  const { ana, taskId, ask } = await setUp()
  await saveAsk(ask)
  await deletePerson(ana)
  expect(await db.asks.count()).toBe(0)
  await expect(saveAsk(ask)).rejects.toThrow('gone')
  const bo = await add('Bo', 'Drawing')
  await saveAsk({ ...ask, personId: bo })
  await deleteTask(taskId)
  await expect(saveAsk({ ...ask, personId: bo })).rejects.toThrow('gone')
  expect(await db.asks.count()).toBe(0)
})
