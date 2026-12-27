/// <reference types="node" />
import { expect, test, type Page } from '@playwright/test'
import { emptyData } from '../data/fixtures'

// Made-up people only.
test.use({ serviceWorkers: 'block' })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const someone = (id: number, name: string, circle = '') => ({ id, name, circle, relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private' })

async function restore(page: Page, people: unknown[]) {
  await page.addInitScript(() => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString() })) })
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData, people } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click()
  await page.waitForTimeout(1300)
}

test('a map with two people shows both names and no "0 circles"', async ({ page }) => {
  await restore(page, [someone(1, 'Ada Test'), someone(2, 'Bo Test')])
  await expect(page.locator('.panel')).toContainText('2 people')
  await expect(page.locator('.panel')).not.toContainText('circles')
  await expect.poll(async () => (await page.locator('svg.map text.name:not(.gone)').allTextContents()).filter((n) => n).sort()).toEqual(['Ada', 'Bo'])
})

test('"What you see" keeps the long explanation folded, so the map stays in view on a phone', async ({ page }) => {
  await restore(page, [someone(1, 'Ada Test', 'Alpha'), someone(2, 'Bo Test', 'Alpha')])
  if (!await button(page, 'What you see').isVisible()) await button(page, 'Menu').click()
  await button(page, 'What you see').click()
  const card = page.getByRole('region', { name: 'What you see' })
  await expect(card.getByText(/^Bigger dot/)).toBeHidden()
  await card.getByText('How to read the dots and lines').click()
  await expect(card.getByText(/^Bigger dot/)).toBeVisible()
  await card.getByText('How to read the dots and lines').click()
  const box = (await card.boundingBox())!
  expect(box.height).toBeLessThan(page.viewportSize()!.height * .62) // folded, some of the map shows
})

test('the search boxes have a 44 px clear button', async ({ page }) => {
  await restore(page, [someone(1, 'Ada Test'), someone(2, 'Bo Test')])
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await expect(button(page, 'Clear the text')).toHaveCount(0)
  await page.getByLabel(/^Search by name/).fill('Ada')
  const clear = button(page, 'Clear the text')
  const b = (await clear.boundingBox())!
  expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44)
  await clear.click()
  await expect(page.getByLabel(/^Search by name/)).toHaveValue('')
  await button(page, 'Map').click(); await button(page, 'Menu').click(); await button(page, 'Help').click()
  await page.getByLabel('Search the help').fill('backup')
  await button(page, 'Clear the text').click()
  await expect(page.getByLabel('Search the help')).toHaveValue('')
})

test('at 320 px the whole sample map fits above the buttons', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('')
  await button(page, 'Look around a sample network').click()
  await page.waitForTimeout(2500)
  const hidden = await page.evaluate(() => {
    const bar = Math.min(...[...document.querySelectorAll('.home .actions')].map((e) => e.getBoundingClientRect().top), innerHeight)
    return [...document.querySelectorAll('svg.map .dot3d:not([data-id=me]) .ball')].filter((b) => { const r = b.getBoundingClientRect(); return r.bottom > bar || r.top < 0 || r.right > innerWidth || r.left < 0 }).length
  })
  expect(hidden).toBe(0)
})
