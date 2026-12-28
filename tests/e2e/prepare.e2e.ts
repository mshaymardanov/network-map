import { expect, test, type Page } from '@playwright/test'

// Stage 3.1 "Before you meet" on a profile. Made-up people only; nothing is sent anywhere.
test.use({ serviceWorkers: 'block' })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const person = (id: number, name: string, more = {}) => ({ id, name, circle: 'Choir', relationshipType: 'community', contactFrequency: 'monthly', lastContact: '2026-10-04', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more })
const data = {
  people: [person(1, 'Ada Example', { need: 'Opening a small bakery' }), person(2, 'Bo Sample', { lastContact: '' })],
  projects: [{ id: 1, name: 'Spring concert', description: '', start: '2026-03-01', end: '2026-05-01', source: 'typed', rawText: '', visibility: 'private' }],
  projectMembers: [{ id: 1, projectId: 1, personId: 1, role: 'Ran the ticket desk', skillIds: [1], example: '', confirmedByUser: true }],
  skills: [{ id: 1, label: 'Budgeting', taxonomyRef: '', parentId: null }],
  personSkills: [{ id: 1, personId: 1, skillId: 1, level: 3, example: '', confirmedByUser: true }],
  tasks: [{ id: 1, description: 'Plan the autumn fair', date: '2026-09-01', status: 'open', kind: 'practical', skillIds: [1], similar: [] }],
  asks: [{ id: 1, taskId: 1, personId: 1, skillId: 1, size: 'advice', message: 'Hi', dateSent: '2026-09-02', outcome: 'helped' as string | null, thanked: false, contactBefore: null, referralPersonId: null }],
  connections: [], taskMatches: [], offers: [], nudges: [],
}
async function open(page: Page, name: string, d = data) {
  await page.addInitScript(() => localStorage.setItem('network-map-settings', JSON.stringify({ apiKey: '', lastBackup: new Date().toISOString(), insightsOff: true })))
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: d })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click(); await button(page, 'Menu').click(); await button(page, 'People').click()
  await button(page, new RegExp(`^${name}`)).click()
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
}

test('before you meet: last contact, projects, what they work on, what you asked, a thank-you owed, then the next idea', async ({ page }) => {
  await open(page, 'Ada Example')
  const prep = page.locator('details.prepare')
  await prep.locator('summary').click()
  await expect(prep).toContainText('4 Oct 2026')
  await expect(prep).toContainText('Spring concert · Ran the ticket desk')
  await expect(prep).toContainText('Opening a small bakery')
  await expect(prep).toContainText(/Budgeting, 2 Sept? 2026: Plan the autumn fair/)
  await expect(prep).toContainText('They helped · Not thanked yet.')
  await expect(prep).toContainText('Thank Ada for the help with budgeting.')
  await prep.getByRole('button', { name: /^I thanked them for budgeting, asked 2 Sept? 2026$/ }).click()
  await expect(prep).toContainText('You thanked them.')
  await expect(prep).toContainText('Ask Ada how this is going: "Opening a small bakery".')
  await page.reload() // the app opens on the map: back to the profile
  await button(page, 'Menu').click(); await button(page, 'People').click(); await button(page, /^Ada Example/).click()
  await page.locator('details.prepare summary').click()
  await expect(page.locator('details.prepare')).toContainText('You thanked them.') // saved
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: test.info().outputPath('prepare.png'), fullPage: true })
})

test('someone with nothing recorded: plain lines, and a question to ask; works with the keyboard', async ({ page }) => {
  await open(page, 'Bo Sample')
  const summary = page.locator('details.prepare summary')
  await summary.focus(); await page.keyboard.press('Enter')
  const prep = page.locator('details.prepare')
  await expect(prep).toContainText('Last contact not known.')
  await expect(prep).toContainText('No projects recorded together yet.')
  await expect(prep).toContainText('Nothing written yet.')
  await expect(prep).toContainText('You have not asked them anything through the app yet.')
  await expect(prep).toContainText('Ask Bo what they are working on now')
  expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44)
})

test('an older thank-you that is owed is listed with its button, after the three newest asks', async ({ page }) => {
  const old = data.asks[0]
  const asks = [{ ...old, id: 1, dateSent: '2026-01-05' }, ...[2, 3, 4].map((id) => ({ ...old, id, dateSent: `2026-0${id + 4}-01`, outcome: id === 4 ? 'helped' : null, thanked: id === 4 }))]
  await open(page, 'Ada Example', { ...data, asks })
  const prep = page.locator('details.prepare')
  await prep.locator('summary').click()
  await expect(prep.locator('.entry')).toHaveCount(4)
  await expect(prep).toContainText('Thank Ada for the help with budgeting.')
  await prep.getByRole('button', { name: /^I thanked them for budgeting, asked 5 Jan 2026$/ }).click()
  await expect(prep.locator('.entry')).toHaveCount(3)
  await expect(prep).not.toContainText('Thank Ada')
})
