import { readAll, tableNames } from './db'
import { askSizes, relationshipTypes, taskKinds, tieSides, type AllData } from './types'

const VERSION = 1
type Check = (v: unknown) => boolean
const str: Check = (v) => typeof v === 'string'
const bool: Check = (v) => typeof v === 'boolean'
const id: Check = (v) => Number.isInteger(v) && (v as number) > 0
const list = (c: Check): Check => (v) => Array.isArray(v) && v.every(c)
const oneOf = (...o: readonly unknown[]): Check => (v) => o.includes(v)
const orNull = (c: Check): Check => (v) => v === null || c(v)
const day: Check = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && new Date(v).getTime() > 0 && new Date(v).toISOString().startsWith(v)
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const contact: Check = (v) => isObject(v) && oneOf('phone', 'email', 'link')(v.kind) && str(v.value) && (v.label === undefined || str(v.label))
const visibility = oneOf('private', 'public')
const rating = oneOf(1, 2, 3, 4, 5)
/** Only a small JPEG made by the app: no other image types, links or scripts can come in through a backup. */
export const MAX_PHOTO = 120_000
export const isPhoto: Check = (v) => typeof v === 'string' && v.length <= MAX_PHOTO && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(v)

const shape: { [K in keyof AllData]: { [F in Exclude<keyof AllData[K][number], 'id'>]: Check } } = {
  people: {
    name: str, circle: str, relationshipType: oneOf(...relationshipTypes), contactFrequency: oneOf('weekly', 'monthly', 'yearly', 'rarely'),
    lastContact: str, tie: oneOf('strong', 'weak'), contacts: list(contact), supportTypes: list(str), careerResources: list(str), notes: str, visibility, otherCircles: (v) => v === undefined || list(str)(v), otherTypes: (v) => v === undefined || list(oneOf(...relationshipTypes))(v),
    tieSides: (v) => v === undefined || isObject(v) && Object.entries(v).every(([k, n]) => (tieSides as readonly string[]).includes(k) && rating(n)),
    closeness: (v) => v === undefined || typeof v === 'number' && v >= 1 && v <= 5, reach: (v) => v === undefined || list(str)(v), influence: (v) => v === undefined || rating(v),
    introduce: (v) => v === undefined || list(str)(v), need: (v) => v === undefined || str(v), needDate: (v) => v === undefined || v === '' || day(v), photo: (v) => v === undefined || v === '' || isPhoto(v),
  },
  projects: { name: str, description: str, start: str, end: str, source: oneOf('spoken', 'pasted', 'uploaded', 'linkedin', 'typed', 'sample'), rawText: str, visibility },
  projectMembers: { projectId: id, personId: id, role: str, skillIds: list(id), example: str, confirmedByUser: bool },
  skills: { label: str, taxonomyRef: str, parentId: orNull(id) },
  personSkills: { personId: id, skillId: id, level: oneOf(1, 2, 3, 4), example: str, confirmedByUser: bool },
  connections: { personA: id, personB: id },
  tasks: { description: str, date: str, status: oneOf('open', 'done'), kind: oneOf(...taskKinds), skillIds: list(id), similar: list((v) => list(id)(v) && (v as number[]).length === 2) },
  taskMatches: { taskId: id, skillId: id, personId: orNull(id) },
  asks: { taskId: id, personId: id, skillId: id, size: oneOf(...askSizes), message: str, dateSent: day, outcome: oneOf('helped', 'declined', 'no reply', null), thanked: bool, contactBefore: (v) => v === null || v === '' || day(v), referralPersonId: orNull(id) },
  offers: { skillId: id, description: str },
  skillPairs: { a: str, b: str, same: bool },
  pairAnswers: { a: id, b: id, answer: oneOf('no', 'unsure'), date: day },
  introductions: { a: id, b: id, why: str, answerA: oneOf('yes', 'no', null), answerB: oneOf('yes', 'no', null), date: day, done: bool },
  nudges: { type: oneOf('reconnect', 'introduce'), personIds: list(id), reason: str, dateShown: str, actedOn: bool },
}

// Which fields point at records in another table.
const links: [keyof AllData, string, keyof AllData][] = [
  ['projectMembers', 'projectId', 'projects'], ['projectMembers', 'personId', 'people'], ['projectMembers', 'skillIds', 'skills'],
  ['skills', 'parentId', 'skills'], ['personSkills', 'personId', 'people'], ['personSkills', 'skillId', 'skills'],
  ['connections', 'personA', 'people'], ['connections', 'personB', 'people'], ['tasks', 'skillIds', 'skills'], ['tasks', 'similar', 'skills'],
  ['taskMatches', 'taskId', 'tasks'], ['taskMatches', 'skillId', 'skills'], ['taskMatches', 'personId', 'people'],
  ['asks', 'taskId', 'tasks'], ['asks', 'personId', 'people'], ['asks', 'skillId', 'skills'], ['asks', 'referralPersonId', 'people'],
  ['offers', 'skillId', 'skills'], ['nudges', 'personIds', 'people'], ['pairAnswers', 'a', 'people'], ['pairAnswers', 'b', 'people'],
  ['introductions', 'a', 'people'], ['introductions', 'b', 'people'],
]

// Only the database is read here. Settings and the API key live elsewhere and never reach this file.
// With a password the file is locked with AES-GCM; the key comes from the password (PBKDF2). The password is never stored.
export async function createBackup(now = new Date(), password = ''): Promise<File> {
  let text = JSON.stringify({ app: 'network-map', version: VERSION, exportedAt: now.toISOString(), data: await readAll() })
  if (password) text = await lock(text, password)
  return new File([text], `network-map-backup-${now.toISOString().slice(0, 10)}${password ? '-locked' : ''}.json`, { type: 'application/json' })
}

export type BackupProblem = 'not-a-backup' | 'newer-version' | 'damaged' | 'wrong-password'
export class BackupError extends Error {
  constructor(public problem: BackupProblem, detail = '') { super(`${problem} ${detail}`.trim()) }
}

const ITERATIONS = 600_000
const toBase64 = (bytes: Uint8Array) => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
async function keyFor(password: string, salt: Uint8Array<ArrayBuffer>) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
async function lock(text: string, password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFor(password, salt), new TextEncoder().encode(text))
  return JSON.stringify({ app: 'network-map', locked: 1, salt: toBase64(salt), iv: toBase64(iv), data: toBase64(new Uint8Array(data)) })
}

export function isLocked(text: string): boolean {
  try { const file = JSON.parse(text); return isObject(file) && file.app === 'network-map' && file.locked === 1 } catch { return false }
}

/** Gives back the readable backup text, ready for parseBackup. */
export async function unlockBackup(text: string, password: string): Promise<string> {
  let salt, iv, data
  try {
    const file = JSON.parse(text)
    ;[salt, iv, data] = [file.salt, file.iv, file.data].map(fromBase64)
  } catch { throw new BackupError('damaged') }
  if (salt.length !== 16 || iv.length !== 12) throw new BackupError('damaged')
  // A wrong password and a changed file look the same to AES-GCM.
  try { return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, await keyFor(password, salt), data)) }
  catch { throw new BackupError('wrong-password') }
}

/** Checks the whole file before anything is replaced. Fields the app doesn't know are dropped. */
export function parseBackup(text: string): AllData {
  let file: unknown
  try { file = JSON.parse(text) } catch { throw new BackupError('not-a-backup') }
  if (!isObject(file) || file.app !== 'network-map' || typeof file.version !== 'number' || !isObject(file.data)) throw new BackupError('not-a-backup')
  if (file.version > VERSION) throw new BackupError('newer-version')
  const source = file.data
  const data = Object.fromEntries(tableNames.map((table) => {
    const rows = source[table] ?? (table === 'skillPairs' || table === 'pairAnswers' || table === 'introductions' ? [] : undefined) // older backups have no skill pairs (before stage 1), answers about who knows whom (before 2.2) or introductions (before 2.4)
    if (!Array.isArray(rows)) throw new BackupError('damaged', table)
    const seen = new Set<unknown>()
    return [table, rows.map((row) => {
      if (!isObject(row) || !id(row.id) || seen.has(row.id)) throw new BackupError('damaged', table)
      seen.add(row.id)
      const clean: Record<string, unknown> = { id: row.id }
      for (const [field, ok] of Object.entries(shape[table]) as [string, Check][]) {
        if (!ok(row[field])) throw new BackupError('damaged', `${table}.${field}`)
        if (row[field] !== undefined) clean[field] = row[field]
      }
      return clean
    })]
  })) as unknown as AllData
  const ids = Object.fromEntries(tableNames.map((n) => [n, new Set(data[n].map((row) => row.id))]))
  for (const [table, field, target] of links) for (const row of data[table]) {
    const value = (row as unknown as Record<string, number | number[] | number[][] | null>)[field]
    if ([value ?? []].flat(2).some((v) => !ids[target].has(v))) throw new BackupError('damaged', `${table}.${field}`)
  }
  const needed = new Map(data.tasks.map((t) => [t.id, t.skillIds]))
  if (data.asks.some((a) => !needed.get(a.taskId)!.includes(a.skillId))) throw new BackupError('damaged', 'asks.skillId')
  return data
}
