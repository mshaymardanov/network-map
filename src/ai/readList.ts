import type { ProjectDraft } from '../data'
import { removeContacts } from './contacts'

/**
 * "Read as a list (no AI)": the first line is the project and its years, then one person per line: name, organisation,
 * what they did. Commas, semicolons or tabs, so rows copied from a table work. Emails, phone numbers and links are taken
 * out first. Nothing is sent anywhere. Returns null when it cannot be read, so the text is kept.
 */
export function readList(text: string): ProjectDraft | null {
  const clean = removeContacts(text, () => '').text
  const lines = clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  if (lines.length < 2) return null
  const split = (line: string) => line.split(line.includes('\t') ? /\t/ : line.includes(';') ? /;/ : /,/).map((f) => f.trim()).filter(Boolean)
  const head = lines[0], years = head.match(/((?:19|20)\d\d)(?:\s*[-–—]\s*((?:19|20)\d\d))?\s*$/)
  const name = (years ? head.slice(0, years.index) : head).replace(/[\s,;\t:–—-]+$/, '').trim()
  if (!name) return null
  const people = lines.slice(1).map(split).filter((f) => f.length && !/^(name|nimi)$/i.test(f[0])).map(([person, org = '', ...did]) => ({
    existingId: null, name: person, circle: org, relationshipType: 'work' as const, role: did.join(', '), example: '', skills: [], contacts: [],
  }))
  if (!people.length) return null
  return { name, description: '', start: years ? `${years[1]}-01-01` : '', end: years?.[2] ? `${years[2]}-12-31` : '', source: 'pasted', rawText: clean.trim(), people }
}
