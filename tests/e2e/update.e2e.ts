import { expect, test, type Page } from '@playwright/test'

// A new version is switched to only on the map with nothing open, and never on the very first visit.
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const mark = (page: Page) => page.evaluate(() => { (window as unknown as { same: boolean }).same = true })
const same = (page: Page) => page.evaluate(() => (window as unknown as { same?: boolean }).same === true) // false after a reload
const newVersion = (page: Page) => page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event('controllerchange')))
const back = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

test('a new version waits while something is open, then comes when back on the map; checked on every return', async ({ page }) => {
  await page.goto('')
  await page.waitForFunction(() => navigator.serviceWorker?.ready.then(() => true), null, { timeout: 15000 }).catch(() => {})
  await page.reload() // now the offline copy is in charge
  test.skip(!await page.evaluate(() => !!navigator.serviceWorker?.controller), 'this browser runs no service worker here')
  await expect(button(page, 'Menu')).toBeVisible()

  const checks = await page.evaluate(() => { let n = 0; navigator.serviceWorker.getRegistration = async () => ({ update: async () => { n++ } }) as never; return new Promise<number>((ok) => { document.addEventListener('visibilitychange', () => setTimeout(() => ok(n), 50)); document.dispatchEvent(new Event('visibilitychange')) }) })
  expect(checks).toBe(1) // coming back into view looks for a new version

  await button(page, 'Menu').click() // something is open
  await mark(page)
  await newVersion(page); await back(page)
  await page.waitForTimeout(500)
  expect(await same(page)).toBe(true) // not now
  await button(page, 'Close').first().click()
  await expect(page.locator('.home .sheet')).toHaveCount(0)
  await Promise.all([page.waitForEvent('load'), back(page)]) // back on the map with nothing open: the new version
  expect(await same(page)).toBe(false)
})

test('the very first install does not reload the page', async ({ page }) => {
  await page.goto('')
  await mark(page)
  await newVersion(page); await back(page)
  await page.waitForTimeout(500)
  expect(await same(page)).toBe(true)
})
