// "Use my own AI chat": the person copies a ready-made prompt into any AI chat and pastes the answer back.
// Nothing here talks to the network. The pasted answer is untrusted: it is parsed as JSON only, and every field is checked.
import { localDay } from '../data'
import { removeContacts } from './contacts'
import { toneAnswer, toneRequest, type Tone } from './changeTone'
import { MAX_TEXT, safeSkills, skillRules, textRules, toDrafts, wrap } from './readProject'
import { taskRequest, toNeeds } from './splitTask'

export type ChatProblem = 'empty' | 'too-long' | 'no-json' | 'cut-off' | 'broken' | 'wrong-shape' | 'nothing' | 'marks' | 'copy-first'
export class ChatError extends Error {
  constructor(public problem: ChatProblem) { super(problem) }
}

const reply = (example: unknown) => `Reply with only one JSON object in exactly this format, and nothing else. This is an example; use what the text says:

${JSON.stringify(example, null, 2)}

- Do not invent anything. When the text does not say, leave the field empty ("" or []).`

const projectExample = {
  projects: [{
    name: 'Spring fair', description: 'A weekend fair for the neighbourhood.', start: '2025-03-01', end: '2025-05-31',
    people: [{ name: 'Mia Example', organisation: 'Residents group', relationship: 'work', role: 'Treasurer', example: 'Kept the budget and paid the stall holders.', skills: [{ label: 'Budgeting', level: 3, example: 'Kept the budget' }] }],
  }],
}

/** Contact details are always taken out: the person pastes this into a chat the app knows nothing about. */
export function projectPrompt(text: string, knownSkills: string[], today = localDay()) {
  return `You read what someone wrote about their projects and list the projects, the people they worked with, and what each person can do. The writer checks your list in an app.

- The writer is not one of the people.
- List only people named in the text, and only skills the text shows or clearly implies.
${skillRules}
- "relationship" is one of "work", "family", "friends", "community", "other": "work" unless the text shows another kind.
- "level" is 1 learning, 2 can do it, 3 experienced, 4 expert.
- Dates are YYYY-MM-DD. When only a month, season or year is given, use its first day for start and its last day for end. Today is ${today}.
${textRules}

${reply(projectExample)}

${wrap(removeContacts(text).text, safeSkills(knownSkills))}`
}

export function taskPrompt(task: string, knownSkills: string[]) {
  const { system, text } = taskRequest(task, safeSkills(knownSkills))
  return `${system}\n- "kind" is one of "practical", "information", "support".\n\n${reply({ kind: 'practical', skills: [{ label: 'Budgeting', similar: [] }] })}\n\n${text}`
}

/** `kept` stays on the device; it is needed to put names back into the answer. */
export function tonePrompt(input: { message: string; tone: Tone; name: string }) {
  const { system, text, kept, contacts } = toneRequest(input)
  return { prompt: `${system}\n\n${reply({ message: 'The rewritten message' })}\n\n${text}`, kept, contacts }
}

/** Finds the JSON object in a pasted reply. Text and ``` marks around it are fine, even text with braces in it. */
export function findJson(pasted: string): Record<string, unknown> {
  const text = pasted.trim()
  if (!text) throw new ChatError('empty')
  if (text.length > MAX_TEXT) throw new ChatError('too-long')
  let problem: ChatProblem = 'no-json'
  // Try each "{...}" in turn; the first that is a valid object is the answer. A broken one is skipped as a whole,
  // so a small object inside a broken answer is never read as if it were the answer.
  for (let start = text.indexOf('{'); start >= 0; ) {
    const end = closing(text, start)
    if (end < 0) { problem = problem === 'broken' ? problem : 'cut-off'; break }
    try {
      const value = JSON.parse(text.slice(start, end + 1))
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) return value
    } catch { problem = 'broken' }
    start = text.indexOf('{', end + 1)
  }
  throw new ChatError(problem)
}

/** Where the object opened at `start` closes, skipping braces inside strings; -1 if it never closes. */
function closing(text: string, start: number) {
  let depth = 0, inString = false
  for (let i = start; i < text.length; i++) {
    const c = text[i]
    if (inString) { if (c === '\\') i++; else if (c === '"') inString = false }
    else if (c === '"') inString = true
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) return i
  }
  return -1
}

export function readProjectAnswer(pasted: string) {
  const answer = findJson(pasted)
  if (!Array.isArray(answer.projects)) throw new ChatError('wrong-shape')
  // Contact details and closeness guesses are not part of this route, even if the chat added them.
  const drafts = toDrafts(answer).map((p) => ({ ...p, people: p.people.map((x) => ({ ...x, contacts: [], tieSides: {} })) }))
  if (!drafts.some((p) => p.name || p.people.length)) throw new ChatError('nothing')
  return drafts
}

export function readTaskAnswer(pasted: string, knownSkills: string[]) {
  const answer = findJson(pasted)
  if (!Array.isArray(answer.skills)) throw new ChatError('wrong-shape')
  const found = toNeeds(answer, safeSkills(knownSkills))
  if (!found.needs.length) throw new ChatError('nothing')
  return found
}

export function readToneAnswer(pasted: string, kept: string[], contacts: number) {
  const answer = findJson(pasted)
  if (typeof answer.message !== 'string') throw new ChatError('wrong-shape')
  if (!answer.message.trim()) throw new ChatError('nothing')
  try { return toneAnswer(answer, kept, contacts) } catch { throw new ChatError('marks') }
}
