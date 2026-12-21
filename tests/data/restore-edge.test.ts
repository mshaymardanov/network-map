import 'fake-indexeddb/auto'
import { describe, expect, test } from 'vitest'
import { parseBackup, sampleData, type AllData } from '../../src/data'

const file = (change: (d: AllData) => void, version: unknown = 1) => {
  const data = sampleData()
  change(data)
  return JSON.stringify({ app: 'network-map', version, data })
}

describe('records that point at something missing are refused', () => {
  const cases: [string, (d: AllData) => void][] = [
    ['connection to a missing person', (d) => { d.connections[0].personB = 999 }],
    ['project member who is missing', (d) => { d.projectMembers[0].personId = 999 }],
    ['member of a missing project', (d) => { d.projectMembers[0].projectId = 999 }],
    ['skill of a missing person', (d) => { d.personSkills[0].personId = 999 }],
    ['missing skill', (d) => { d.personSkills[0].skillId = 999 }],
    ['ask to a missing person', (d) => { d.asks.push({ id: 1, taskId: 999, personId: 999, message: '', dateSent: '', outcome: null, thanked: false, referralPersonId: null }) }],
  ]
  test.each(cases)('%s', (_, change) => { expect(() => parseBackup(file(change))).toThrow('damaged') })
})

test('odd version numbers and cut-off files are refused', () => {
  expect(() => parseBackup(file(() => {}, '1'))).toThrow('not-a-backup')
  expect(() => parseBackup(file(() => {}).slice(0, -20))).toThrow('not-a-backup')
  expect(() => parseBackup('')).toThrow('not-a-backup')
})
