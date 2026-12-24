import { expect, test } from 'vitest'
import { ChatError, findJson, projectPrompt, readProjectAnswer, readTaskAnswer, readToneAnswer, taskPrompt, tonePrompt } from '../../src/ai/chat'

const project = (extra: Record<string, unknown> = {}) => ({ projects: [{ name: 'Autumn workshop', description: 'Two days', start: '2025-09-01', end: '', people: [{ name: 'Ada Test', role: 'Host', skills: [{ label: 'Budgeting', level: 3, example: '' }] }], ...extra }] })
const problem = (fn: () => unknown) => { try { fn(); return 'read' } catch (e) { expect(e).toBeInstanceOf(ChatError); return (e as ChatError).problem } }

test('nested braces and brackets inside strings, a BOM, Windows line ends and a top-level array around the object are fine', () => {
  const p = project({ description: 'Notes {like this} and [that] and a } alone' })
  expect(readProjectAnswer('\uFEFF' + JSON.stringify(p, null, 2).replace(/\n/g, '\r\n'))[0].description).toBe('Notes {like this} and [that] and a } alone')
  expect(readProjectAnswer('```JSON\n[' + JSON.stringify(project()) + ']\n```')[0].name).toBe('Autumn workshop')
  expect(readProjectAnswer('~~~\n' + JSON.stringify(project()) + '\n~~~')[0].name).toBe('Autumn workshop')
})

test('smart quotes, comments and trailing commas are refused with "broken", not a crash', () => {
  const smart = JSON.stringify(project()).replace(/"/g, (_, i) => (i % 2 ? '\u201d' : '\u201c'))
  expect(problem(() => readProjectAnswer(smart))).toBe('broken')
  expect(problem(() => readProjectAnswer('{"projects": [], // none\n}'))).toBe('broken')
  expect(problem(() => readProjectAnswer('{"projects": [{"name": "A",},]}'))).toBe('broken')
})

test('the wrong types are refused or emptied, never shown as objects', () => {
  expect(problem(() => readProjectAnswer('{"projects": {"name": "A"}}'))).toBe('wrong-shape')
  expect(problem(() => readProjectAnswer('{"projects": "Autumn workshop"}'))).toBe('wrong-shape')
  expect(problem(() => readProjectAnswer('{"projects": [null, 1, "x", []]}'))).toBe('nothing')
  // __proto__ in JSON is an own key, never the object's prototype.
  expect(problem(() => readProjectAnswer('{"__proto__": {"projects": [{"name": "A"}]}}'))).toBe('wrong-shape')
  const [p] = readProjectAnswer(JSON.stringify({ projects: [{ name: ['Autumn'], description: { a: 1 }, start: 20250901, end: null, people: [
    { name: ['Ada'] }, { name: 'Bo Test', role: ['Host'], organisation: 7, example: true, skills: 'Budgeting' },
    { name: 'Cy Test', skills: [{ label: ['Budgeting'] }, { label: 'Baking', level: '3' }, { label: 'Sewing', level: 2.5 }] },
  ] }] }))
  expect([p.name, p.description, p.start, p.end]).toEqual(['', '', '', ''])
  expect(p.people.map((x) => [x.name, x.role, x.circle, x.example, x.skills.map((s) => [s.label, s.level])])).toEqual([
    ['Bo Test', '', '', '', []],
    ['Cy Test', '', '', '', [['Baking', 2], ['Sewing', 2]]],
  ])
  expect(problem(() => readProjectAnswer('{"projects": [{"name": "", "people": [{"name": ["Ada"]}]}]}'))).toBe('nothing')
})

test('contact details and closeness the chat added anyway are dropped', () => {
  const [p] = readProjectAnswer(JSON.stringify(project({ people: [{ name: 'Ada Test', contacts: [{ kind: 'email', value: 'ada@example.com' }], closeness: { time: 5, emotion: 5, trust: 5, help: 5 } }] })))
  expect(p.people[0]).toMatchObject({ contacts: [], tieSides: {} })
})

test('huge fields are read as plain text up to the size limit; one character more is refused', () => {
  const big = 'x'.repeat(150_000)
  expect(readProjectAnswer(JSON.stringify(project({ description: big })))[0].description).toHaveLength(150_000)
  const tooBig = JSON.stringify(project({ description: 'x'.repeat(200_000) }))
  expect(problem(() => readProjectAnswer(tooBig))).toBe('too-long')
})

test('cut off answers are told apart from broken ones', () => {
  const full = JSON.stringify(project(), null, 2)
  for (const n of [1, 20, 60, full.length - 1]) expect(problem(() => readProjectAnswer(full.slice(0, n))), `${n}`).toBe('cut-off')
  expect(problem(() => readProjectAnswer('}{'))).toBe('cut-off')
  expect(problem(() => findJson('"just a string"'))).toBe('no-json')
})

// BUG (medium): findJson takes everything from the first "{" to the last "}". A brace in the text the chat writes
// after (or before) the JSON makes the answer unreadable, although the brief says extra text around the JSON is fine.
// Steps: the chat answers with the JSON and then "Fields I could not fill are left empty, e.g. {"end": ""}." or
// "Done :}" -> "The answer has a small typing mistake in its format" and the person cannot go on.
// src/ai/chat.ts, findJson: `const start = text.indexOf('{'), end = text.lastIndexOf('}')`.
test('text with a brace after the JSON is still extra text', () => {
  expect(readProjectAnswer('```json\n' + JSON.stringify(project()) + '\n```\nI left unknown fields empty, such as {"end": ""}.')[0].name).toBe('Autumn workshop')
})
test('text with a brace before the JSON is still extra text', () => {
  expect(readProjectAnswer('Here is the {format} you asked for:\n' + JSON.stringify(project()))[0].name).toBe('Autumn workshop')
})

test('two whole JSON objects in one answer: the first is read (the person checks it before saving)', () => {
  const p = JSON.stringify(project())
  expect(readProjectAnswer(`${p}\n\nOr, shorter:\n${p}`)).toEqual(readProjectAnswer(p))
})

test('a broken answer is never half-read from a small object inside it', () => {
  expect(problem(() => readProjectAnswer('{ projects: [ {"name": "x", "people": []} ] }'))).toBe('broken')
})

test('task answers: odd spacing and casing in labels, duplicates, similar as the wrong type', () => {
  const found = readTaskAnswer(JSON.stringify({ kind: 'support', skills: [
    { label: '  writing GRANT applications ', similar: 'Budgeting' }, { label: 'Writing  grant applications', similar: [] },
    { label: 'Budgeting', similar: [' writing grant applications', 'Budgeting', 7, null] }, { label: ['x'] }, 'Carpentry',
  ] }), ['Writing grant applications', 'Budgeting'])
  expect(found).toEqual({ kind: 'support', needs: [{ label: 'Writing grant applications', similar: [] }, { label: 'Budgeting', similar: ['Writing grant applications'] }] })
  expect(problem(() => readTaskAnswer('{"kind":"practical","skills":{"label":"x"}}', []))).toBe('wrong-shape')
  expect(problem(() => readTaskAnswer('{"kind":"practical","skills":["Budgeting"]}', []))).toBe('nothing')
})

// BUG (low): "kind" and "relationship" must match the lower-case words exactly. "Information" or "Family" from a chat
// silently becomes "practical" / "work": a news-type task is then ranked like a practical one, a family member is filed as work.
// src/ai/splitTask.ts toNeeds (`taskKinds.find((k) => k === answer?.kind)`), src/ai/readProject.ts toDrafts (relationship).
test('kind and relationship are read whatever their casing', () => {
  expect(readTaskAnswer('{"kind":"Information","skills":[{"label":"Budgeting","similar":[]}]}', []).kind).toBe('information')
  expect(readProjectAnswer(JSON.stringify(project({ people: [{ name: 'Ada Test', relationship: 'Family' }] })))[0].people[0].relationshipType).toBe('family')
})

test('tone: wrong types, an empty message, invented and lost marks', () => {
  const { kept, contacts } = tonePrompt({ message: 'Hi Ada, mail me at me@example.com.', tone: 'friendly', name: 'Ada Test' })
  expect(kept).toEqual(['me@example.com', 'Ada'])
  expect(problem(() => readToneAnswer('{"message": ["Hi"]}', kept, contacts))).toBe('wrong-shape')
  expect(problem(() => readToneAnswer('{"text": "Hi"}', kept, contacts))).toBe('wrong-shape')
  expect(problem(() => readToneAnswer('{"message": "   "}', kept, contacts))).toBe('nothing')
  expect(problem(() => readToneAnswer('{"message": "Hi [mark 2]!"}', kept, contacts))).toBe('marks') // lost the email
  expect(problem(() => readToneAnswer('{"message": "Hi [mark 2], [mark 1], [mark 3]"}', kept, contacts))).toBe('marks') // invented one
  expect(problem(() => readToneAnswer('{"message": "Hi [mark 0], [mark 1]"}', kept, contacts))).toBe('marks')
  expect(readToneAnswer('{"message": "Hey [mark 2]! Write to [mark 1] or [mark 1]."}', kept, contacts)).toBe('Hey Ada! Write to me@example.com or me@example.com.')
  // The name may be left out; the message can still be sent.
  expect(readToneAnswer('{"message": "Hello, write to [mark 1]."}', kept, contacts)).toBe('Hello, write to me@example.com.')
  // HTML in the answer stays text.
  expect(readToneAnswer('{"message": "<b>Hi</b> [mark 1]"}', kept, contacts)).toBe('<b>Hi</b> me@example.com')
})

// BUG (medium): a mark the chat wrote slightly differently ("[Mark 1]" at the start of a sentence, "[mark1]", "[ mark 1 ]")
// is neither put back nor refused. With only a name mark, the message to a real person then reads "[Mark 1], could you...".
// Steps: Ask page, no key, Copy for my AI chat, paste {"message": "[Mark 1], could you look at the budget?"}, Read the answer:
// the message box shows "[Mark 1], could you look at the budget?". src/ai/changeTone.ts toneAnswer, regex /\[mark (\d+)\]/g.
test('a mark with other casing or spacing is put back or refused, never left in the message', () => {
  const { kept, contacts } = tonePrompt({ message: 'Hi Ada, could you look at the budget?', tone: 'formal', name: 'Ada Test' })
  for (const odd of ['[Mark 1]', '[mark1]', '[ mark 1 ]', '[MARK 1]']) {
    let out = ''
    try { out = readToneAnswer(JSON.stringify({ message: `${odd}, could you look at the budget?` }), kept, contacts) } catch { continue }
    expect(out, odd).toBe('Ada, could you look at the budget?')
  }
})

test('prompts: no contact details, known skills that hold contact details left out, names with regex marks are hidden', () => {
  const p = projectPrompt('Ada worked with me. Ring 040 123 4567 or see https://example.com/ada', ['Budgeting', 'ada@example.com'], '2026-12-24')
  expect(p).not.toMatch(/4567|example\.com/)
  expect(p).toContain('<known_skills>\nBudgeting\n</known_skills>')
  expect(taskPrompt('Find a sound person, ask bo@example.com', ['Budgeting', '+358 40 123 4567'])).not.toMatch(/bo@example|4567/)
  const tone = tonePrompt({ message: 'Hi Ann (Test), and hi Ann.', tone: 'shorter', name: 'Ann (Test)' })
  expect(tone.prompt).not.toContain('Ann')
  expect(tone.contacts).toBe(0)
})
