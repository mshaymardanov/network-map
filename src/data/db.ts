import Dexie, { type EntityTable } from 'dexie'
import type { AllData } from './types'

type Tables = { [K in keyof AllData]: EntityTable<AllData[K][number], 'id'> }

export const db = new Dexie('network-map') as Dexie & Tables
db.version(1).stores({
  people: '++id',
  projects: '++id',
  projectMembers: '++id, projectId, personId',
  skills: '++id',
  personSkills: '++id, personId, skillId',
  connections: '++id, personA, personB',
  tasks: '++id',
  taskMatches: '++id, taskId',
  asks: '++id, taskId, personId',
  offers: '++id',
  nudges: '++id',
})
db.version(2).stores({ skillPairs: '++id' })
db.version(3).stores({ pairAnswers: '++id' }) // a new table only: nothing already stored changes
db.version(4).stores({ introductions: '++id' }) // a new table only

export const tableNames = db.tables.map((t) => t.name) as (keyof AllData)[]

// New records start private and unconfirmed unless the caller says otherwise.
db.people.hook('creating', (_, row) => { row.visibility ??= 'private'; row.contacts ??= [] })
db.projects.hook('creating', (_, row) => { row.visibility ??= 'private' })
db.projectMembers.hook('creating', (_, row) => { row.confirmedByUser ??= false })
db.personSkills.hook('creating', (_, row) => { row.confirmedByUser ??= false })

export async function readAll(): Promise<AllData> {
  return db.transaction('r', db.tables, async () =>
    Object.fromEntries(await Promise.all(tableNames.map(async (n) => [n, await db.table(n).toArray()]))) as AllData)
}

// Skill answers alone are not data: they are kept by name for when people come back.
const isEmpty = async () => (await Promise.all(db.tables.filter((t) => t.name !== 'skillPairs').map((t) => t.count()))).every((n) => n === 0)

/** Fills an empty app. Returns false and changes nothing if any data exists, even if another tab just added it. */
export async function fillIfEmpty(data: AllData) {
  return db.transaction('rw', db.tables, async () => {
    if (!(await isEmpty())) return false
    await replaceAll(data)
    return true
  })
}

/** The sample network is open while every project in the app is a sample one. */
export async function sampleOpen() {
  const all = await db.projects.toArray()
  return all.length > 0 && all.every((p) => p.source === 'sample')
}

/** Removes the sample network, and only that: returns false and changes nothing once real projects exist. Skill answers stay, as in isEmpty. */
export async function removeSample() {
  return db.transaction('rw', db.tables, async () => {
    if (!(await sampleOpen())) return false
    for (const table of db.tables) if (table.name !== 'skillPairs') await table.clear()
    return true
  })
}

/** Swaps everything for `data`. One transaction: if any part fails, the old data stays. */
export async function replaceAll(data: AllData) {
  await db.transaction('rw', db.tables, async () => {
    for (const n of tableNames) {
      await db.table(n).clear()
      await db.table(n).bulkAdd(data[n])
    }
  })
}

export const emptyData = () => Object.fromEntries(tableNames.map((n) => [n, []])) as unknown as AllData

export async function countData() {
  return { people: await db.people.count(), projects: await db.projects.count(), skills: await db.skills.count(), empty: await isEmpty() }
}

/** Asks the browser to keep the data rather than clear it by itself when space runs low. True if it will. */
export async function keepStorage() { try { return (await navigator.storage?.persist?.()) ?? false } catch { return false } }
/** Whether the browser has agreed to keep the data. */
export async function storageKept() { try { return (await navigator.storage?.persisted?.()) ?? false } catch { return false } }
