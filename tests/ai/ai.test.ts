import { afterEach, expect, test, vi } from 'vitest'
import { AiError, changeTone, readProject, removeContacts, splitTask, suggestSkills } from '../../src/ai'
import { buildRequest, schema, toDrafts } from '../../src/ai/readProject'

afterEach(() => vi.unstubAllGlobals())

test('contact details are taken out, dates and amounts stay', () => {
  const gone = ['ana@example.com', 'mailto:a.b+c@mail.example.fi', 'jörg@exämple.de', '+358 40 123 4567', '040 123 4567', '040-1234567', '(555) 123-4567', '555-123-4567', '555-1234', '+44 (0)20 7946 0958', '8 800 555 35 35',
    'https://example.com/x?y=1', 'www.example.com', 'linkedin.com/in/ana-silva', 'fi.linkedin.com/in/ana', 'example.org/team']
  for (const c of gone) {
    const r = removeContacts(`Call Ana ${c} soon`)
    expect(r.text, c).toMatch(/^Call Ana \[(email|link|phone) removed\] soon$/)
    expect(r.count, c).toBe(1)
  }
  for (const s of ['2024-2025', '2026-03-02', '2.3.2026 - 15.5.2026', '02/03/2026', '2026-03-02 2026-05-15', 'budget 45 000 euros', '1200 guests', 'Ana Silva, e.g. budgets', 'version 2.0/3.1'])
    expect(removeContacts(s)).toEqual({ text: s, count: 0 })
})

const sse = (stop: string, text: string) => [
  ['message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }],
  ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }],
  ['content_block_delta', { index: 0, delta: { type: 'text_delta', text } }],
  ['content_block_stop', { index: 0 }],
  ['message_delta', { delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 2 } }],
  ['message_stop', {}],
].map(([type, d]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...(d as object) })}\n\n`).join('')

const settings = { apiKey: 'test-key', model: 'claude-sonnet-5-5' }
const input = { text: 'Ana (ana@example.com) did the budget', knownSkills: ['Budgeting'], sendContacts: false }
const answer = { projects: [{ name: 'BIP', description: '', start: '2025-03-01', end: 'spring', people: [{ name: 'Ana', organisation: 'HQ', relationship: 'work', role: 'Budget', example: '', skills: [{ label: 'Budgeting', level: 3, example: '' }], contacts: [] }] }] }
const fakeFetch = (status: number, body: string, type = 'text/event-stream') => {
  const f = vi.fn(async (_url: string, _init: RequestInit) => new Response(body, { status, headers: { 'content-type': type, 'x-should-retry': 'false' } }))
  vi.stubGlobal('fetch', f)
  return f
}
const problem = (p: Promise<unknown>) => p.then(() => 'none', (e: AiError) => e.problem)

test('sends only the text and skill names, without contact details, to Anthropic', async () => {
  const f = fakeFetch(200, sse('end_turn', JSON.stringify(answer)))
  const drafts = await readProject(settings, input)
  expect(drafts[0]).toMatchObject({ name: 'BIP', start: '2025-03-01', end: '', people: [{ name: 'Ana', circle: 'HQ', skills: [{ label: 'Budgeting', level: 3 }] }] })
  expect(f).toHaveBeenCalledTimes(1)
  const [url, init] = f.mock.calls[0]
  expect(new URL(url).origin).toBe('https://api.anthropic.com')
  const body = JSON.parse(String(init.body))
  expect(body.model).toBe('claude-sonnet-5-5')
  expect(body.messages[0].content).toContain('Ana ([email removed]) did the budget')
  expect(String(init.body)).not.toContain('ana@example.com')
  expect(String(init.body)).not.toContain('test-key')

  await readProject(settings, { ...input, knownSkills: ['Call bo@example.com', 'Singing'] })
  expect(String(f.mock.calls[1][1].body)).toContain('Singing')
  expect(String(f.mock.calls[1][1].body)).not.toContain('bo@example.com')

  await readProject(settings, { ...input, sendContacts: true })
  expect(String(f.mock.calls[2][1].body)).toContain('ana@example.com')
})

test('problems get a plain reason', async () => {
  const f = fakeFetch(200, '')
  expect(await problem(readProject({ ...settings, apiKey: '' }, input))).toBe('no-key')
  expect(await problem(readProject(settings, { ...input, text: 'x'.repeat(200_001) }))).toBe('too-long')
  expect(f).not.toHaveBeenCalled()
  fakeFetch(200, sse('refusal', '')); expect(await problem(readProject(settings, input))).toBe('refused')
  fakeFetch(200, sse('max_tokens', '{"proj')); expect(await problem(readProject(settings, input))).toBe('too-long')
  const error = (type: string, message: string) => JSON.stringify({ type: 'error', error: { type, message } })
  fakeFetch(401, error('authentication_error', 'bad'), 'application/json'); expect(await problem(readProject(settings, input))).toBe('bad-key')
  fakeFetch(429, error('rate_limit_error', 'slow'), 'application/json'); expect(await problem(readProject(settings, input))).toBe('busy')
  fakeFetch(400, error('invalid_request_error', 'Your credit balance is too low'), 'application/json'); expect(await problem(readProject(settings, input))).toBe('no-credit')
})

test('odd answers never break the screen', () => {
  for (const a of [null, {}, [], { projects: 'x' }, { projects: [null] }]) expect(toDrafts(a)).toEqual([])
  expect(toDrafts({ projects: [{ people: [{ name: ' ' }, { name: 'Bo', relationship: 'enemy', skills: [{ label: 'X', level: 9 }], contacts: [{ kind: 'fax', value: '1' }] }] }] })[0].people)
    .toMatchObject([{ name: 'Bo', relationshipType: 'work', skills: [{ label: 'X', level: 2 }], contacts: [] }])
  expect(buildRequest('t', [], '2026-12-21').schema).toBe(schema)
})

test('suggested skills: contact details are never sent, odd answers become an empty list', async () => {
  const f = fakeFetch(200, sse('end_turn', JSON.stringify({ skills: [{ label: 'Budgeting', level: 3, example: 'x' }, { label: '' }] })))
  expect(await suggestSkills(settings, { text: 'Money questions, ask ana@example.com', knownSkills: ['Budgeting', 'bo@example.com'] })).toEqual([{ label: 'Budgeting', level: 3, example: 'x' }])
  expect(String(f.mock.calls[0][1].body)).not.toMatch(/ana@example|bo@example/)
  fakeFetch(200, sse('end_turn', 'null'))
  expect(await suggestSkills(settings, { text: 'x', knownSkills: [] })).toEqual([])
})

test('splitting a task sends the task and skill names only, and trusts only known labels', async () => {
  const f = fakeFetch(200, sse('end_turn', JSON.stringify({ kind: 'information', skills: [{ label: 'budgeting', similar: ['bookkeeping', 'Made up', 'Budgeting'] }, { label: 'Budgeting', similar: [] }, { label: '', similar: [] }, { label: 'Diving', similar: 'x' }] })))
  expect(await splitTask(settings, { text: 'Plan the money, call +358 40 123 4567', knownSkills: ['Budgeting', 'Bookkeeping', 'bo@example.com'] }))
    .toEqual({ kind: 'information', needs: [{ label: 'Budgeting', similar: ['Bookkeeping'] }, { label: 'Diving', similar: [] }] })
  const body = String(f.mock.calls[0][1].body)
  expect(body).toContain('Plan the money')
  expect(body).not.toMatch(/123 4567|bo@example/)
  fakeFetch(200, sse('end_turn', 'null'))
  expect(await splitTask(settings, { text: 'x', knownSkills: [] })).toEqual({ kind: 'practical', needs: [] })
})

test('changing the tone hides the name and contact details from Claude and puts them back', async () => {
  const message = 'Hi ana,\nremember, Ana Silva? Anabel says hi. Call +358 40 123 4567 or ana@example.com.'
  const reply = (text: string) => fakeFetch(200, sse('end_turn', JSON.stringify({ message: text })))
  const f = reply('Hey [mark 3]! Call [mark 2] or write to [mark 1].')
  expect(await changeTone(settings, { message, tone: 'friendly', name: 'Ana Silva' })).toBe('Hey ana! Call +358 40 123 4567 or write to ana@example.com.')
  const body = String(f.mock.calls[0][1].body)
  expect(body).toContain('Anabel says hi')
  expect(body).not.toMatch(/Ana Silva|Hi ana|123 4567|ana@example/)
  for (const bad of ['', 'Call [mark 2].', '[mark 1] [mark 2] [mark 9]']) { // empty, a contact lost, an unknown mark
    reply(bad)
    expect(await problem(changeTone(settings, { message, tone: 'shorter', name: 'Ana Silva' }))).toBe('failed')
  }
})
