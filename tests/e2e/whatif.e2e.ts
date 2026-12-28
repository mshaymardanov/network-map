import { expect, test, type Page } from '@playwright/test'

// Stage 3.2 "What if we lost touch?" on a bridge. Made-up sample people only; nothing is changed or sent.
test.use({ serviceWorkers: 'block' })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const map = (page: Page) => page.getByRole('group', { name: 'Map of your people' })
const ball = (page: Page, name: string) => map(page).getByRole('button', { name: new RegExp(`^${name}, `) }).first()

test('on a bridge: the two circles light up, the bridge fades, one step to take, open that person, close', async ({ page }) => {
  await page.goto('')
  await button(page, 'Look around a sample network').click()
  await page.waitForTimeout(1200)
  await ball(page, 'Lena Berg').focus(); await page.keyboard.press('Enter')
  const card = page.locator('.sheet')
  await button(page, 'What if we lost touch?').click()
  await expect(card.getByRole('heading', { name: 'If you lost touch with Lena' })).toBeVisible()
  await expect(card).toContainText('Without Lena, no one you recorded links Old office directly with Harbour project.')
  await expect(card).toContainText(/One step: get to know \S+ \S+ in Harbour project yourself, perhaps through Lena/)
  await expect(card.getByRole('button', { name: /^Open / })).toBeFocused()
  await expect.poll(() => page.locator('svg.map g.faded[data-id^="p"]').count()).toBeGreaterThan(0)
  const lena = await page.evaluate(() => [...document.querySelectorAll('svg.map g[data-id^="p"]')].find((g) => g.getAttribute('aria-label')?.startsWith('Lena Berg'))?.classList.contains('faded'))
  expect(lena).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.waitForTimeout(1500); await page.screenshot({ path: test.info().outputPath('whatif.png') })
  const open = card.getByRole('button', { name: /^Open / })
  const who = (await open.textContent())!.replace('Open ', '')
  await open.click()
  await expect(card.getByRole('heading', { level: 2 })).toContainText(who)
  await card.getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('.sheet')).toHaveCount(0)
})

test('someone who is not a bridge has no such button', async ({ page }) => {
  await page.goto('')
  await button(page, 'Look around a sample network').click()
  await page.waitForTimeout(1200)
  await ball(page, 'Anna Lund').focus(); await page.keyboard.press('Enter')
  await expect(page.locator('.sheet h2')).toContainText('Anna Lund')
  await expect(button(page, 'What if we lost touch?')).toHaveCount(0)
})

test('320 px, a bridge to two circles with long names: the lit people stay clear of the card; the step is someone still in touch', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const someone = (id: number, name: string, circle: string, more = {}) => ({ id, name, circle, relationshipType: 'work', contactFrequency: 'rarely', lastContact: '2026-11-01', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more })
  const long = 'Northern Harbour Logistics Cooperative Association'
  const people = [someone(1, 'Mira Holt', 'Riverside Choir'), someone(2, 'Choir Alto', 'Riverside Choir'), someone(3, 'Choir Bass', 'Riverside Choir'),
    someone(4, 'Harbour Pilot', long, { tie: 'strong' }), someone(5, 'Harbour Clerk', long), someone(6, 'Harbour Crane', long),
    someone(7, 'Sleepy Climber', 'Hill Club', { tie: 'strong', lastContact: '2020-01-01' }), someone(8, 'Club Runner', 'Hill Club')]
  const connections = [[1, 4], [4, 5], [1, 7], [7, 8], [1, 8], [1, 2]].map(([a, b], i) => ({ id: i + 1, personA: a, personB: b }))
  await page.addInitScript(() => localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString(), insightsOff: true })))
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { people, connections, projects: [], projectMembers: [], skills: [], personSkills: [], tasks: [], taskMatches: [], asks: [], offers: [], nudges: [] } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click(); await page.waitForTimeout(1300)
  await ball(page, 'Mira Holt').focus(); await page.keyboard.press('Enter')
  await button(page, 'What if we lost touch?').click()
  const card = page.locator('.sheet')
  await expect(card).toContainText(`directly with ${long} or Hill Club`)
  await expect(card).not.toContainText('Sleepy Climber') // not seen for years: someone still in touch is offered instead
  await page.waitForTimeout(1500)
  const under = await page.evaluate(() => {
    const s = document.querySelector('.sheet')!.getBoundingClientRect()
    return [...document.querySelectorAll('svg.map g[data-id^="p"]:not(.faded)')].map((g) => g.getBoundingClientRect()).filter((r) => r.y + r.height / 2 > s.top).length
  })
  expect(under).toBe(0)
})
