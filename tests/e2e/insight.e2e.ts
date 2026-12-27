/// <reference types="node" />
import { expect, test, type Page } from '@playwright/test'
import { emptyData } from '../data/fixtures'

// Stage 2.3: one insight a day. Made-up people only.
test.use({ serviceWorkers: 'block' })
test.beforeEach(({ page }) => page.addInitScript(() => { localStorage.setItem('network-map-guide', JSON.stringify({ ...JSON.parse(localStorage.getItem('network-map-guide') ?? '{}'), hintsOff: true })) })) // hints come before the line
const button = (page: Page, name: string | RegExp) => page.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name })
const someone = (id: number, name: string, circle: string) => ({ id, name, circle, relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private' })
const people = [someone(1, 'Ada Test', 'Alpha'), someone(2, 'Bo Test', 'Alpha'), someone(3, 'Cy Test', 'Beta'), someone(4, 'Di Test', 'Beta'), someone(5, 'Ed Test', 'Gamma'), someone(6, 'Fay Test', 'Gamma'), someone(7, 'Gil Test', 'Delta'), someone(8, 'Hal Test', 'Delta')]
const line = (page: Page) => page.getByRole('region', { name: 'Something you recorded' })
const DAY = 864e5

async function restore(page: Page) {
  await page.addInitScript(() => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString() })) })
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData, people, connections: [{ id: 1, personA: 1, personB: 3 }] } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await page.reload() // the insight is worked out when the app opens
}

test('one line a day: the same all day, tap to act, hide until tomorrow, then another kind that lights its people', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-27T10:00:00'))
  await restore(page)
  await expect(line(page)).toContainText('2 of your 4 circles have no recorded link to another. Answer a few quick questions?')
  for (const b of await line(page).getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(43.9)
  await line(page).getByRole('button').first().click()
  await expect(page.getByRole('region', { name: /know each other\?$/ })).toBeVisible()
  await expect(line(page)).toHaveCount(0) // one thing at a time
  await button(page, 'Stop for now').click()
  await page.reload()
  await expect(line(page)).toContainText('2 of your 4 circles') // the same all day
  await button(page, 'Hide this until tomorrow').click()
  await expect(line(page)).toHaveCount(0)
  await page.reload()
  await expect(button(page, 'Add a project')).toBeVisible()
  await page.waitForTimeout(600)
  await expect(line(page)).toHaveCount(0)

  await page.clock.setFixedTime(new Date(new Date('2026-12-27T10:00:00').getTime() + DAY))
  await page.reload()
  await expect(line(page)).toContainText(/is the only link you have recorded between (Alpha and Beta|Beta and Alpha)\./)
  await line(page).getByRole('button').first().click()
  await expect.poll(() => page.locator('svg.map g[data-id^="p"]:not(.faded)').count()).toBe(2)
})

test('turned off in Settings, it does not show', async ({ page }) => {
  await restore(page)
  await expect(line(page)).toBeVisible()
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await page.getByLabel('Show one insight a day on the map').uncheck()
  await button(page, 'Map').click()
  await page.reload()
  await expect(button(page, 'Add a project')).toBeVisible()
  await page.waitForTimeout(600)
  await expect(line(page)).toHaveCount(0)
})

test('the line does not cover people or buttons, and the sample shows it under its bar', async ({ page }) => {
  await page.goto('')
  await button(page, 'Look around a sample network').click()
  await expect(page.locator('.samplebar')).toBeVisible()
  await page.reload()
  await expect(line(page)).toBeVisible()
  const box = (await line(page).boundingBox())!, bar = (await page.locator('.samplebar').boundingBox())!
  expect(box.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1)
  await page.waitForTimeout(1500)
  const under = await page.locator('svg.map g[data-id^="p"]').evaluateAll((els, b) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.right > b.x && r.left < b.x + b.width && r.bottom > b.y && r.top < b.y + b.height }).length, box)
  expect(under).toBe(0)
})

test('with the sample checklist open, the line sits under the whole sample bar', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('network-map-guide', JSON.stringify({ hintsOff: true, checklistClosed: false })))
  await page.goto('')
  await button(page, 'Look around a sample network').click()
  await expect(page.locator('.samplebar .checklist')).toBeVisible()
  await page.reload()
  await expect(line(page)).toBeVisible()
  const box = (await line(page).boundingBox())!, bar = (await page.locator('.samplebar').boundingBox())!
  expect(box.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1)
})
