import type { RelationshipType } from './types'

export type Mode = 'light' | 'dark'
export interface Settings {
  apiKey: string
  model: 'claude-sonnet-5-5' | 'claude-opus-5-5'
  theme: 'auto' | Mode
  colours: Record<Mode, Partial<Record<RelationshipType, string>>> // only the ones the user changed
  lastBackup: string // ISO time, or '' if never
  simpleMap: boolean // no glow or pulses on the map
  nudgeFrom: string // YYYY-MM-DD: no reconnect nudge before this day (a week after first use), '' until the app first looks
}
const KEY = 'network-map-settings'
const defaults: Settings = { apiKey: '', model: 'claude-sonnet-5-5', theme: 'dark', colours: { light: {}, dark: {} }, lastBackup: '', simpleMap: false, nudgeFrom: '' }

export function getSettings(): Settings {
  try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') } } catch { return defaults }
}
export function saveSettings(change: Partial<Settings>): Settings {
  const next = { ...getSettings(), ...change }
  localStorage.setItem(KEY, JSON.stringify(next))
  return next
}

const WEEK = 7 * 24 * 60 * 60 * 1000
export const backupIsDue = (lastBackup: string, people: number, now = Date.now()) =>
  people > 0 && (!lastBackup || now - Date.parse(lastBackup) > WEEK)
