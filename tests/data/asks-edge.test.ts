import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { createBackup, db, deleteAsk, emptyData, getPerson, getTask, listDueAsks, localDay, parseBackup, readAll, replaceAll, saveAsk, savePerson, saveTask, updateAsk, type Person } from '../../src/data'
import { changeTone } from '../../src/ai'
import { t } from '../../src/ui/strings'
import { vi, afterEach } from 'vitest'

// Made-up people only.
beforeEach(() => replaceAll(emptyData()))
afterEach(() => vi.unstubAllGlobals())
type Input = Parameters<typeof savePerson>[1]
const person = (name: string, skills: string[], lastContact = ''): Input => ({ name, circle: '', relationshipType: 'work' as Person['relationshipType'], contactFrequency: 'rarely', lastContact, tie: 'weak', contacts: [], notes: '', knowsByHand: [], skills: skills.map((label) => ({ label, level: 2, example: '' })) })
const task = async (...labels: string[]) => { const id = await saveTask({ description: 'A cake', kind: 'practical', needs: labels.map((label) => ({ label, similar: [] })) }); return { id, skills: (await db.tasks.get(id))!.skillIds } }
const day = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d }

test('one person asked for two skills: two asks, answered apart', async () => {
  const ana = await savePerson(null, person('Ana', ['Baking', 'Icing'])), { id, skills } = await task('Baking', 'Icing')
  const [a, b] = [await saveAsk({ taskId: id, personId: ana, skillId: skills[0], message: 'a' }), await saveAsk({ taskId: id, personId: ana, skillId: skills[1], message: 'b' })]
  expect(a).not.toBe(b)
  await updateAsk(a, { outcome: 'declined' })
  expect((await listDueAsks(day(7))).map((x) => x.id)).toEqual([b])
  await deleteAsk(b)
  expect((await getTask(id))!.asks.map((x) => [x.skill, x.ask.outcome])).toEqual([['Baking', 'declined']])
})

test('due exactly on day 7 at any hour, oldest first; a double tap logs one ask', async () => {
  const ana = await savePerson(null, person('Ana', ['Baking'])), bo = await savePerson(null, person('Bo', ['Baking'])), { id, skills: [skillId] } = await task('Baking')
  const [x, y] = await Promise.all([1, 2].map(() => saveAsk({ taskId: id, personId: ana, skillId, message: 'a' })))
  expect(x).toBe(y)
  const z = await saveAsk({ taskId: id, personId: bo, skillId, message: 'b' })
  await db.asks.update(x, { dateSent: '2026-03-25' }); await db.asks.update(z, { dateSent: '2026-03-24' }) // the clocks change in between
  expect(await listDueAsks(new Date(2026, 2, 30, 23, 59))).toEqual([])
  expect((await listDueAsks(new Date(2026, 2, 31, 0, 0))).map((a) => a.name)).toEqual(['Bo'])
  expect((await listDueAsks(new Date(2026, 3, 1, 0, 0))).map((a) => a.name)).toEqual(['Bo', 'Ana'])
})

test('skill taken away before the check-back: the ask keeps its name, has no level, and can be backed up', async () => {
  const ana = await savePerson(null, person('Ana', ['Baking'])), { id, skills: [skillId] } = await task('Baking')
  const ask = await saveAsk({ taskId: id, personId: ana, skillId, message: 'a' })
  await savePerson(ana, person('Ana', []))
  expect((await getTask(id))!.asks).toMatchObject([{ skill: 'Baking', match: undefined }])
  await updateAsk(ask, { outcome: 'helped' })
  const all = await readAll()
  expect(parseBackup(await (await createBackup()).text())).toEqual(all)
  await replaceAll(emptyData()); await replaceAll(all)
  expect((await getTask(id))!.asks).toMatchObject([{ skill: 'Baking', ask: { outcome: 'helped', message: 'a' } }])
})

test('an answer tapped by mistake and changed gives "last in touch" its old date back', async () => {
  const ana = await savePerson(null, person('Ana', ['Baking'], '2020-01-01')), { id, skills: [skillId] } = await task('Baking')
  const ask = await saveAsk({ taskId: id, personId: ana, skillId, message: 'a' })
  await updateAsk(ask, { outcome: 'helped' }); expect((await getPerson(ana))!.person.lastContact).toBe(localDay())
  await updateAsk(ask, { outcome: null }); await updateAsk(ask, { outcome: 'no reply' })
  expect((await getPerson(ana))!.person.lastContact).toBe('2020-01-01')
})

test('changing an old answer while a newer ask waits does not leave two open asks for the same thing', async () => {
  const ana = await savePerson(null, person('Ana', ['Baking'])), { id, skills: [skillId] } = await task('Baking')
  const ask = { taskId: id, personId: ana, skillId }
  const old = await saveAsk({ ...ask, message: 'old' }); await updateAsk(old, { outcome: 'no reply' })
  await saveAsk({ ...ask, message: 'new' })
  await updateAsk(old, { outcome: null })
  await saveAsk({ ...ask, message: 'new, changed' })
  expect((await db.asks.toArray()).map((a) => a.message)).toEqual(['old', 'new, changed'])
})

const draft = (more: Partial<Parameters<typeof t.ask.draft>[0]> = {}) => t.ask.draft({ first: 'Ana', description: 'Bake a cake', need: 'Baking', good: 'Baking', project: null, size: 'advice', dormant: false, ...more })

test('drafts: no project, a similar skill, capitals, long and odd task texts', () => {
  expect(draft()).toContain('I thought of you because you are good at Baking.')
  expect(draft({ need: 'Design', good: 'Drawing' })).toMatch(/good at Drawing\. Could I ask for your advice on Design\?/)
  expect(draft({ need: 'SQL', good: 'SQL' })).toContain('good at SQL')
  expect(draft({ description: ' Bake\n\n a cake? ' })).toContain('this: Bake a cake?\n')
  expect(draft({ description: 'x'.repeat(161) })).toContain('I am working on something and could use some help.\n')
  expect(draft({ project: 'Spring fair', dormant: true })).toMatch(/It has been a while[^]*because of Spring fair/)
  for (const size of ['advice', 'small', 'big'] as const) expect(draft({ size })).toMatch(/know someone who could help\?$/)
})
test('names of languages and programs keep their capital', () => {
  for (const s of ['English', 'JavaScript', 'PowerPoint']) expect(draft({ need: s, good: s })).not.toContain(s[0].toLowerCase() + s.slice(1))
})

const sse = (text: string) => [
  ['message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }],
  ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }], ['content_block_delta', { index: 0, delta: { type: 'text_delta', text } }], ['content_block_stop', { index: 0 }],
  ['message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 2 } }], ['message_stop', {}],
].map(([type, d]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...(d as object) })}\n\n`).join('')
/** Claude sends the message back word for word. */
async function echo(message: string, name: string) {
  let sent = ''
  vi.stubGlobal('fetch', async (_: unknown, init: { body: string }) => {
    const { messages } = JSON.parse(init.body), c = messages[0].content
    sent = (typeof c === 'string' ? c : c[0].text).match(/<message>\n([^]*)\n<\/message>/)![1]
    return new Response(sse(JSON.stringify({ message: sent })), { headers: { 'content-type': 'text/event-stream' } })
  })
  return { back: await changeTone({ apiKey: 'test-key', model: 'claude-sonnet-5-5' }, { message, tone: 'friendly', name }), sent: () => sent }
}
test('odd names come back unchanged and are not sent', async () => {
  for (const name of ['Will', 'Mark', 'Ana de la Test', 'Åsa-Li (neighbour)', "O'Test", '$& $1']) {
    const message = `Hi ${name.split(' ')[0]}, will you mark this? ${name}, call 040 123 4567 or 040 123 4567.`
    const { back, sent } = await echo(message, name)
    expect(back, name).toBe(message)
    expect(sent(), name).not.toContain(name)
  }
})
test('a person saved as "mark" does not break the marks', async () => {
  const message = 'Hi mark, call 040 123 4567.'
  expect((await echo(message, 'mark')).back).toBe(message)
})
