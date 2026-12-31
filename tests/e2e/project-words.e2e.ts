import { expect, test, type Page } from '@playwright/test'

// In the projects view the map talks about projects; what is about circles says so. The made-up sample network.
test.use({ serviceWorkers: 'block' })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const view = (page: Page, name: string) => page.locator('.switch').getByRole('button', { name, exact: true })

test('projects view: projects are named as projects, the bridge card names circles, no circle insight or drag hint', async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString(), nudgeFrom: '2999-01-01', lastReview: '2999-01-01' })) })
  await page.goto('')
  await button(page, 'Look around a sample network').click()
  await view(page, 'Projects').click()
  const project = page.locator('svg.map text.circlename').first()
  await expect(project).toHaveAttribute('aria-label', /, project with \d+ (people|person)$/)
  await expect(page.locator('.insight')).toHaveCount(0)
  await expect(page.getByText('Drag a person onto another circle')).toHaveCount(0)
  const key = button(page, 'What you see') // not on a phone
  if (await key.isVisible()) {
    await key.click()
    await expect(page.getByText('Projects that share people')).toBeVisible()
    await button(page, 'Close').first().click()
  }
  const lena = page.getByRole('group', { name: 'Map of your people' }).getByRole('button', { name: /^Lena Berg/ })
  await page.waitForTimeout(900) // people are still floating to their place
  const box = (await lena.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page.locator('.goldline').first()).toHaveText(/^Your only recorded link between the circles /)
})

test('projects view: a project whose people all worked together again later still has its circle, with its number of people', async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString(), insightsOff: true, nudgeFrom: '2999-01-01', lastReview: '2999-01-01' })) })
  await page.goto('')
  await button(page, 'Look around a sample network').click()
  await view(page, 'Projects').click()
  await expect(page.locator('p.panel')).toContainText('5 projects')
  const office = page.locator('svg.map text.circlename', { hasText: 'Office move' })
  await expect(office).toHaveCount(1)
  await expect(office).toHaveAttribute('aria-label', /^Office move, project with \d+ people$/)
  await page.waitForTimeout(1200)
  const names = await page.evaluate(() => [...document.querySelectorAll('svg.map text.circlename')].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }))
  for (const [i, a] of names.entries()) for (const b of names.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true) // no project names overlap
  await page.screenshot({ path: test.info().outputPath('office.png') })
})
