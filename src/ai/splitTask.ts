import { nameKey, taskKinds, type TaskKind } from '../data'
import { AiError, askClaude, type AiSettings } from './client'
import { removeContacts } from './contacts'
import { array, list, MAX_TEXT, object, safeSkills, str, text, textRules, wrap } from './readProject'

export interface TaskNeed { label: string; similar: string[] }

/** Splits a task into the skills it needs. Only the task and skill names are sent: matching people to skills happens on the device. */
export async function splitTask(settings: AiSettings, input: { text: string; knownSkills: string[] }, signal?: AbortSignal): Promise<{ kind: TaskKind; needs: TaskNeed[] }> {
  if (input.text.length > MAX_TEXT) throw new AiError('too-long')
  const known = safeSkills(input.knownSkills)
  return toNeeds(await askClaude(settings, taskRequest(input.text, known), signal), known)
}

/** Only the task, without contact details, and skill names go out. */
export function taskRequest(task: string, known: string[]) {
  return {
    schema: object({
      kind: { type: 'string', enum: [...taskKinds], description: 'practical: something has to be made or done. information: the writer needs news, ideas, contacts, a job or another opportunity. support: the writer needs encouragement or a big personal favour.' },
      skills: array(object({
        label: text('A concrete skill in 1 to 4 words, such as "Budgeting"'),
        similar: array(text('A label from the known skills list')),
      })),
    }),
    system: `You read a task someone needs help with and split it into the concrete skills it needs from other people. The app then looks for people with those skills, so each one should be something a single person could help with.

- List 1 to 6 skills, most important first. If the text is not a task, return an empty list.
- When a skill in the known skills list covers a need, use that exact label.
- In "similar", list other labels from the known skills list, copied exactly, whose owner could probably help with this need too. Leave it empty when none fits.
${textRules}`,
    text: wrap(removeContacts(task).text, known),
  }
}

/** Checks an answer: labels are trimmed and kept once, and "similar" may only name skills that are on the map. */
export function toNeeds(reply: unknown, known: string[]): { kind: TaskKind; needs: TaskNeed[] } {
  const answer = reply as { kind?: unknown; skills?: unknown } | null
  const exact = new Map(known.map((k) => [nameKey(k), k])), used = new Set<string>()
  const needs = list(answer?.skills).map((s) => {
    const label = exact.get(nameKey(str(s.label))) ?? str(s.label)
    const similar = (Array.isArray(s.similar) ? s.similar : []).map((x) => exact.get(nameKey(str(x)))).filter((x): x is string => !!x && x !== label)
    return { label, similar: [...new Set(similar)] }
  }).filter((n) => n.label && !used.has(nameKey(n.label)) && used.add(nameKey(n.label)))
  return { kind: taskKinds.find((k) => k === str(answer?.kind).toLowerCase()) ?? 'practical', needs }
}
