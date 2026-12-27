/// <reference types="node" />
import { expect, test, type Page } from '@playwright/test'
import { emptyData } from '../data/fixtures'

// Stage 2.2 "Do they know each other?". Made-up people only.
test.use({ serviceWorkers: 'block' })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name })
const someone = (id: number, name: string, circle: string) => ({ id, name, circle, relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private' })
const four = [someone(1, 'Ada Test', 'Alpha'), someone(2, 'Bo Test', 'Alpha'), someone(3, 'Cy Test', 'Beta'), someone(4, 'Di Test', 'Beta')]
const card = (page: Page) => page.getByRole('region', { name: /know each other\?$/ })

async function restore(page: Page, people: unknown[]) {
  await page.addInitScript(() => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString() })) })
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData, people } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click()
}

test('from the menu: the two light up; yes makes a link and two bridges; nothing comes by itself', async ({ page }) => {
  await restore(page, four)
  await expect(button(page, 'Add a project')).toBeVisible()
  await page.waitForTimeout(800)
  await expect(card(page)).toHaveCount(0) // by itself only from stage 2.3's insight line
  await button(page, 'Menu').click(); await button(page, 'Do they know each other?').click()
  await expect(card(page).getByRole('heading')).toHaveText('Do Ada Test and Cy Test know each other?')
  await expect(card(page)).toContainText('Ada Test is in Alpha and Cy Test in Beta. Nothing you have recorded links these two circles yet.')
  await expect(card(page)).toContainText('Question 1 of 1')
  await expect.poll(() => page.locator('svg.map g[data-id^="p"]:not(.faded)').count()).toBe(2)
  for (const b of await card(page).getByRole('button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(43.9)
  await button(page, 'Yes, they do').click()
  await expect(page.getByText('Thank you. 1 new link is on the map.')).toBeVisible()
  await expect(page.locator('.panel')).toContainText('2 bridges')
  await button(page, 'Menu').click(); await button(page, 'Do they know each other?').click()
  await expect(page.getByText('Nothing to ask right now')).toBeVisible()
})

test('no is remembered and never asked again; not sure and Stop for now leave it unknown; the menu asks any time', async ({ page }) => {
  await restore(page, four)
  await button(page, 'Menu').click(); await button(page, 'Do they know each other?').click()
  await button(page, 'No').click()
  await expect(page.getByText('Thank you. Your answers are kept.')).toBeVisible()
  await expect(page.locator('.panel')).toContainText('0 bridges')
  await button(page, 'Menu').click(); await button(page, 'Do they know each other?').click()
  await expect(card(page).getByRole('heading')).toHaveText('Do Ada Test and Di Test know each other?') // Ada and Cy are not asked again
  await button(page, 'Not sure').click()
  await button(page, 'Menu').click(); await button(page, 'Do they know each other?').click()
  await expect(card(page).getByRole('heading')).toHaveText('Do Bo Test and Cy Test know each other?') // not sure: asked again only after 90 days
  await button(page, 'Stop for now').click()
  await expect(card(page)).toHaveCount(0)
  await expect(button(page, 'Add a project')).toBeVisible()
  // a backup keeps the answers
  const kept = await page.evaluate(() => new Promise<number>((done) => { const r = indexedDB.open('network-map'); r.onsuccess = () => { const q = r.result.transaction('pairAnswers').objectStore('pairAnswers').count(); q.onsuccess = () => done(q.result) } }))
  expect(kept).toBe(2)
})

test('the sample: the menu asks, keyboard only', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString(), nudgeFrom: '2000-01-01' })))
  await page.goto('')
  await button(page, 'Look around a sample network').click()
  await button(page, 'Menu').click()
  await button(page, 'Do they know each other?').focus(); await page.keyboard.press('Enter')
  await expect(card(page)).toContainText('Question 1 of 5')
  await button(page, 'Yes, they do').focus(); await page.keyboard.press('Enter')
  await expect(card(page)).toContainText('Question 2 of 5')
})

test('the card never covers the two people it asks about (sample, every question)', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString(), nudgeFrom: '2000-01-01' })))
  await page.goto('')
  await button(page, 'Look around a sample network').click()
  await button(page, 'Menu').click(); await button(page, 'Do they know each other?').click()
  for (let i = 1; i <= 5; i++) {
    await expect(card(page)).toContainText(`Question ${i} of 5`)
    await page.waitForTimeout(1500) // the map settles
    const c = (await card(page).boundingBox())!
    // the middle of each lit person is outside the card (above it on a phone, to its left on a wide screen)
    const middles = await page.locator('svg.map g[data-id^="p"]:not(.faded)').evaluateAll((gs) => gs.map((g) => { const r = g.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] }))
    expect(middles).toHaveLength(2)
    for (const [x, y] of middles) expect(x < c.x || y < c.y, `question ${i}: person at ${Math.round(x)},${Math.round(y)}, card from ${Math.round(c.x)},${Math.round(c.y)}`).toBe(true)
    await button(page, 'Not sure').click()
  }
})
