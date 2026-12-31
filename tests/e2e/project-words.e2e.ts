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
