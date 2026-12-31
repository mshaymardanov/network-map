import type { RelationshipType } from './types'

export type Mode = 'light' | 'dark'
export interface Settings {
  apiKey: string
  model: 'claude-sonnet-5-5' | 'claude-opus-5-5'
  theme: 'auto' | Mode
  colours: Record<Mode, Partial<Record<RelationshipType, string>>> // only the ones the user changed
  lastBackup: string // ISO time, or '' if never
  simpleMap: boolean // no glow or pulses on the map
  backupLater: { at: string; people: number } // "Later" on the backup reminder: when, and how many people there were then; at '' if never
  insightsOff: boolean // no insight line on the map
  nudgeFrom: string // YYYY-MM-DD: no reconnect nudge before this day (a week after first use), '' until the app first looks
  lastReview: string // YYYY-MM-DD: the last five-minute review started, or when the app first looked; '' until then
  reviewLater: string // YYYY-MM-DD: "Later" on the review card, '' if not
  mapGroup: 'circles' | 'projects' // the map grouped by circles or by project
}
const KEY = 'network-map-settings'
const defaults: Settings = { apiKey: '', model: 'claude-sonnet-5-5', theme: 'dark', colours: { light: {}, dark: {} }, lastBackup: '', simpleMap: false, backupLater: { at: '', people: 0 }, insightsOff: false, nudgeFrom: '', lastReview: '', reviewLater: '', mapGroup: 'circles' }

export function getSettings(): Settings {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return defaults }
}
export function saveSettings(change: Partial<Settings>): Settings {
  const next = { ...getSettings(), ...change }
  localStorage.setItem(KEY, JSON.stringify(next))
  return next
}

const WEEK = 7 * 24 * 60 * 60 * 1000
/** A week since the last backup, unless "Later" was pressed less than a week ago and fewer than 10 people have been added since. */
export const backupIsDue = (lastBackup: string, people: number, now = Date.now(), later = { at: '', people: 0 }) =>
  people > 0 && (!lastBackup || now - Date.parse(lastBackup) > WEEK) && !(later.at && now - Date.parse(later.at) < WEEK && people - later.people < 10)
