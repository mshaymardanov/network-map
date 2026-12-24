import { expect, test } from 'vitest'
import { projectPrompt, readProjectAnswer, readTaskAnswer, readToneAnswer, taskPrompt, tonePrompt } from '../../src/ai'

const good = { projects: [{ name: 'Autumn workshop', description: 'Two days', start: '2025-09-01', end: '2025-09-30', people: [{ name: 'Ada Test', organisation: 'Club', relationship: 'friends', role: 'Host', example: 'Ran it', skills: [{ label: 'Running workshops', level: 4, example: 'Ran it' }] }] }] }

test('the project prompt has the format, an example and the text, without contact details', () => {
  const p = projectPrompt('Ada Test (ada@example.com, +358 40 123 4567) ran the workshop.', ['Budgeting'], '2026-12-24')
  expect(p).toContain('Reply with only one JSON object')
  expect(p).toContain('"projects"')
  expect(p).toContain('Do not invent anything')
  expect(p).toContain('<known_skills>\nBudgeting\n</known_skills>')
  expect(p).toContain('Ada Test')
  expect(p).not.toContain('ada@example.com')
  expect(p).not.toContain('4567')
})

test('a pasted answer is read with text and code marks around it', () => {
  const pasted = `Sure! Here is the JSON:\n\`\`\`json\n${JSON.stringify(good, null, 2)}\n\`\`\`\nLet me know if you need more.`
  const [p] = readProjectAnswer(pasted)
  expect(p).toMatchObject({ name: 'Autumn workshop', start: '2025-09-01', end: '2025-09-30' })
  expect(p.people[0]).toMatchObject({ name: 'Ada Test', circle: 'Club', relationshipType: 'friends', role: 'Host', skills: [{ label: 'Running workshops', level: 4, example: 'Ran it' }] })
})

test('every field is checked; odd values become empty, extras are dropped, HTML stays plain text', () => {
  const odd = { projects: [{ name: '<img src=x onerror=alert(1)>', start: '2025-02-30', end: 7, people: [
    { name: 'Bo', relationship: 'enemy', skills: [{ label: 'Baking', level: 9 }, { label: '' }, 'x'], contacts: [{ kind: 'phone', value: '123' }], closeness: { time: 5 } },
    { name: '' }, 'nobody',
  ] }], extra: { run: 'code' } }
  const [p] = readProjectAnswer(JSON.stringify(odd))
  expect(p.name).toBe('<img src=x onerror=alert(1)>') // shown as text by Preact, never as HTML
  expect([p.start, p.end]).toEqual(['', ''])
  expect(p.people).toHaveLength(1)
  expect(p.people[0]).toMatchObject({ name: 'Bo', relationshipType: 'work', contacts: [], tieSides: {}, skills: [{ label: 'Baking', level: 2 }] })
})

test('unreadable answers say what is wrong', () => {
  const problem = (text: string) => { try { readProjectAnswer(text); return 'read' } catch (e) { return (e as Error).message } }
  expect(problem('   ')).toBe('empty')
  expect(problem('I could not find any projects.')).toBe('no-json')
  expect(problem(JSON.stringify(good).slice(0, 80))).toBe('cut-off')
  expect(problem("{ projects: [ { name: 'x' } ] }")).toBe('broken')
  expect(problem('[1, 2]')).toBe('no-json')
  expect(problem('{"people": []}')).toBe('wrong-shape')
  expect(problem('{"projects": []}')).toBe('nothing')
  expect(problem('x'.repeat(200_001))).toBe('too-long')
})

test('task: prompt and answer', () => {
  const p = taskPrompt('Find money for the fair, call 040 123 4567', ['Writing grant applications'])
  expect(p).toContain('"skills"')
  expect(p).not.toContain('4567')
  const found = readTaskAnswer('```\n{"kind":"information","skills":[{"label":"writing grant applications","similar":["Made up"]},{"label":"Budgeting","similar":[]}]}\n```', ['Writing grant applications'])
  expect(found).toEqual({ kind: 'information', needs: [{ label: 'Writing grant applications', similar: [] }, { label: 'Budgeting', similar: [] }] })
  expect(() => readTaskAnswer('{"kind":"x","skills":[]}', [])).toThrow('nothing')
  expect(() => readTaskAnswer('{"kind":"x"}', [])).toThrow('wrong-shape')
})

test('tone: names and contacts go out as marks and come back', () => {
  const { prompt, kept, contacts } = tonePrompt({ message: 'Hi Ada, could you help? Call me on +358 40 123 4567.', tone: 'formal', name: 'Ada Test' })
  expect(prompt).not.toContain('Ada')
  expect(prompt).not.toContain('4567')
  expect(readToneAnswer('{"message": "Dear [mark 2], would you help? My number is [mark 1]."}', kept, contacts)).toBe('Dear Ada, would you help? My number is +358 40 123 4567.')
  expect(() => readToneAnswer('{"message": "Dear [mark 2], would you help?"}', kept, contacts)).toThrow('marks') // the phone number was lost
  expect(() => readToneAnswer('{"message": "Hi [mark 9]"}', kept, contacts)).toThrow('marks')
})
