import 'fake-indexeddb/auto'
import { beforeEach, expect, test } from 'vitest'
import { db, emptyData, replaceAll, saveProjects, savePerson, saveTask } from '../../src/data'

// A skill first saved in small letters takes the spelling with capitals when someone types it so. Made-up people only.
beforeEach(() => replaceAll(emptyData()))
const project = (name: string, label: string) => ({ name, description: '', start: '', end: '', source: 'typed' as const, rawText: '', people: [{ existingId: null, name: 'Ada Example', circle: '', relationshipType: 'work' as const, role: '', example: '', contacts: [], skills: [{ label, level: 2 as const, example: '' }] }] })

test('"vr", then "VR": one skill, spelled VR; a spelling with capitals is not undone by small letters', async () => {
  await saveProjects([project('One', 'vr')])
  await saveTask({ description: 'Make a VR tour', kind: 'practical', needs: [{ label: 'VR', similar: [] }] })
  expect((await db.skills.toArray()).map((s) => s.label)).toEqual(['VR'])
  await saveProjects([project('Two', 'vr')])
  await savePerson(null, { name: 'Bo Sample', circle: '', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], notes: '', knowsByHand: [], skills: [{ label: 'vr', level: 1, example: '' }] })
  expect((await db.skills.toArray()).map((s) => s.label)).toEqual(['VR'])
})

test('"Budgeting" stays as first typed when "BUDGETING" or "budgeting" comes later', async () => {
  await saveProjects([project('One', 'Budgeting'), project('Two', 'budgeting')])
  await saveTask({ description: 'x', kind: 'practical', needs: [{ label: 'BUDGETING', similar: [] }] })
  expect((await db.skills.toArray()).map((s) => s.label)).toEqual(['Budgeting'])
})
