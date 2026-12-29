import { expect, test, type Page } from '@playwright/test'

// Stage 3.3 time travel by project dates. Made-up sample people only; nothing is changed or sent.
test.use({ serviceWorkers: 'block' })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const lit = (page: Page) => page.locator('svg.map g[data-id^="p"]:not(.faded)').count()

test('the slider goes back through the recorded projects: fewer people lit, then all again, then close', async ({ page }) => {
  await page.goto('')
  await button(page, 'Look around a sample network').click()
  await page.waitForTimeout(1200)
  await button(page, 'Menu').click(); await button(page, 'Time travel').click()
  const card = page.getByRole('region', { name: 'Time travel' })
  await expect(card).toContainText('Only people from projects you recorded')
  const slider = card.getByRole('slider', { name: 'Month' })
  await expect(slider).toBeVisible()
  const max = Number(await slider.getAttribute('max'))
  expect(max).toBeGreaterThan(0)
  const now = await lit(page)
  await page.waitForTimeout(1500)
  const under = () => page.evaluate(() => { const c = document.querySelector('.sheet')!.getBoundingClientRect(); return [...document.querySelectorAll('svg.map g[data-id^="p"]:not(.faded)')].filter((g) => { const r = g.getBoundingClientRect(); const x = r.x + r.width / 2, y = r.y + r.height / 2; return x > c.left && x < c.right && y > c.top && y < c.bottom }).length })
  expect(await under()).toBe(0) // everyone lit is in view, clear of the card
  await page.screenshot({ path: test.info().outputPath('travel-end.png') })
  expect(now).toBeGreaterThan(0)
  await slider.focus(); await page.keyboard.press('Home')
  await expect(card.getByRole('status')).toContainText(/^\w+ \d{4}: \d+ (people|person) from 1 project\. This month: /)
  await expect.poll(() => lit(page)).toBeLessThan(now)
  await page.keyboard.press('End')
  await expect.poll(() => lit(page)).toBe(now)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect((await slider.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await page.keyboard.press('Home'); await page.waitForTimeout(1200)
  await page.screenshot({ path: test.info().outputPath('travel.png') })
  await card.getByRole('button', { name: 'Close' }).click()
  await expect(card).toHaveCount(0)
  await expect.poll(() => page.locator('svg.map g.faded').count()).toBe(0)
})

async function restore(page: Page, projects: { id: number; start: string; end: string }[]) {
  const person = (id: number) => ({ id, name: `P${id} Test`, circle: 'Choir', relationshipType: 'community', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private' })
  const data = { people: [1, 2, 3].map(person), projects: projects.map((p) => ({ name: `Project ${p.id}`, description: '', source: 'typed', rawText: '', visibility: 'private', ...p })),
    projectMembers: projects.map((p, i) => ({ id: i + 1, projectId: p.id, personId: i + 1, role: '', skillIds: [], example: '', confirmedByUser: true })),
    skills: [], personSkills: [], connections: [], tasks: [], taskMatches: [], asks: [], offers: [], nudges: [] }
  await page.addInitScript(() => localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString(), insightsOff: true })))
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click()
  await button(page, 'Menu').click(); await button(page, 'Time travel').click()
}

test('no project dates: a plain note instead of the slider', async ({ page }) => {
  await restore(page, [{ id: 1, start: '', end: '' }])
  await expect(page.getByText('No project has a date yet.')).toBeVisible()
  await expect(page.getByRole('slider')).toHaveCount(0)
})

test('one dated project and one without a date: the slider has one step and says one project is left out', async ({ page }) => {
  await restore(page, [{ id: 1, start: '2025-04-01', end: '' }, { id: 2, start: '', end: 'soon' }])
  const card = page.getByRole('region', { name: 'Time travel' })
  await expect(card).toContainText('1 project has no date and is left out.')
  await expect(card.getByRole('status')).toHaveText('April 2025: 1 person from 1 project. This month: Project 1')
  await expect(card.getByRole('slider')).toBeDisabled()
  await expect.poll(() => lit(page)).toBe(1)
})
