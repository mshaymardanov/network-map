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
    ['ask to a missing person', (d) => { d.asks.push({ id: 1, taskId: 999, personId: 999, skillId: 1, size: 'advice', message: '', dateSent: '2026-01-01', outcome: null, thanked: false, contactBefore: null, referralPersonId: null }) }],
    ...([['a broken date', { dateSent: '2026-02-30' }], ['no date', { dateSent: '' }], ['a skill the task does not need', { skillId: 2 }]] as const).map(([what, part]): [string, (d: AllData) => void] => [`ask with ${what}`, (d) => {
      d.tasks.push({ id: 1, description: '', date: '', status: 'open', kind: 'practical', skillIds: [1], similar: [] })
      d.asks.push({ id: 1, taskId: 1, personId: 1, skillId: 1, size: 'advice', message: '', dateSent: '2026-01-01', outcome: null, thanked: false, contactBefore: null, referralPersonId: null, ...part })
    }]),
  ]
  test.each(cases)('%s', (_, change) => { expect(() => parseBackup(file(change))).toThrow('damaged') })
})

test('odd version numbers and cut-off files are refused', () => {
  expect(() => parseBackup(file(() => {}, '1'))).toThrow('not-a-backup')
  expect(() => parseBackup(file(() => {}).slice(0, -20))).toThrow('not-a-backup')
  expect(() => parseBackup('')).toThrow('not-a-backup')
})
