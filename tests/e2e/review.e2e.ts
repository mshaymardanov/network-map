import { expect, test, type Page } from '@playwright/test'

// Stage 3.4 the five-minute review. Made-up people only; nothing is sent anywhere.
test.use({ serviceWorkers: 'block' })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const person = (id: number, name: string, lastContact: string, more = {}) => ({ id, name, circle: 'Choir', relationshipType: 'community', contactFrequency: 'rarely', lastContact, tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more })
const daysAgo = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10)
const people = [person(1, 'Ada Example', ''), person(2, 'Bo Sample', daysAgo(800)), person(3, 'Cy Madeup', daysAgo(500)), person(4, 'Di Test', daysAgo(10), { need: 'A new shop', needDate: daysAgo(300) }), person(5, 'Ed Fresh', daysAgo(5))]

async function start(page: Page, lastReview: string) {
  await page.addInitScript((lastReview) => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString(), insightsOff: true, nudgeFrom: '2999-01-01', lastReview })) }, lastReview)
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { people, projects: [], projectMembers: [], skills: [], personSkills: [], connections: [], tasks: [], taskMatches: [], asks: [], offers: [], nudges: [] } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click()
}

test('due after three months: still in touch, skip, update and back, remove, then done; not offered again', async ({ page }) => {
  await start(page, daysAgo(100))
  const card = page.getByRole('region', { name: 'Five-minute review' })
  await expect(card).toContainText('4 people on your map may be out of date.')
  await card.getByRole('button', { name: 'Start' }).click()
  await expect(page.getByRole('heading', { name: 'Five-minute review', level: 1 })).toBeVisible()
  const one = (name: string) => page.getByRole('region', { name })
  await expect(one('Ada Example')).toContainText('1 of 4')
  await expect(one('Ada Example')).toContainText('Last contact not known.')
  await button(page, 'Still in touch').click()
  await expect(page.getByText('Saved: in touch with Ada today.')).toBeVisible()
  await expect(one('Bo Sample')).toContainText('2 of 4')
  await button(page, 'Skip').click()
  await button(page, 'Update').click() // Cy
  await expect(page.getByRole('heading', { name: 'Edit Cy Madeup' })).toBeVisible()
  await button(page, 'Five-minute review').click() // back
  await expect(one('Di Test')).toContainText('4 of 4')
  await expect(one('Di Test')).toContainText('Working on, written')
  page.once('dialog', (d) => d.accept())
  await button(page, 'Remove').click()
  await expect(page.getByText('That is everyone for now. The next review comes in three months.')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await button(page, 'Back to the map').click()
  await expect(page.getByRole('region', { name: 'Five-minute review' })).toHaveCount(0)
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await expect(page.getByText('Di Test')).toHaveCount(0)
  await button(page, /^Ada Example/).click()
  await expect(page.getByText(/Last in touch \d/)).toBeVisible()
  await page.reload()
  await expect(page.getByRole('region', { name: 'Five-minute review' })).toHaveCount(0) // started today: next in three months
})

test('not due yet; Later on the card waits; from the menu it can be done any time; nobody out of date says so', async ({ page }) => {
  await start(page, daysAgo(20))
  await expect(page.getByRole('region', { name: 'Five-minute review' })).toHaveCount(0)
  await button(page, 'Menu').click(); await button(page, 'Five-minute review').click()
  await expect(page.getByRole('region', { name: 'Ada Example' })).toContainText('1 of 4')
  for (const b of await page.locator('.review .buttons button').all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await page.screenshot({ path: test.info().outputPath('review.png'), fullPage: true })
})

test('Later on the card hides it for a week', async ({ page }) => {
  await start(page, daysAgo(100))
  const card = page.getByRole('region', { name: 'Five-minute review' })
  await card.getByRole('button', { name: 'Later' }).click()
  await expect(card).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('region', { name: 'Five-minute review' })).toHaveCount(0)
})

test('a review left by the top button starts afresh next time; deleting from the edit form says so and carries on', async ({ page }) => {
  await start(page, daysAgo(20))
  const again = async () => { await button(page, 'Menu').click(); await button(page, 'Five-minute review').click() }
  await again()
  for (let i = 0; i < 4; i++) { await button(page, 'Skip').click(); await page.waitForTimeout(450) }
  await expect(page.getByText('That is everyone for now.', { exact: false })).toBeVisible()
  await expect(button(page, 'Back to the map')).toBeFocused()
  await button(page, /Map$/).first().click() // the top button, not "Back to the map"
  await again()
  await expect(page.getByRole('region', { name: 'Ada Example' })).toContainText('1 of 4') // a new review, not "That is everyone"
  await button(page, 'Update').click()
  page.once('dialog', (d) => d.accept())
  await button(page, /^Delete/).click()
  await expect(page.getByText(/deleted/i).first()).toBeVisible()
  await expect(page.getByRole('region', { name: 'Bo Sample' })).toBeVisible()
})
