import { expect, test, type Page } from '@playwright/test'
import { makeReal } from './real'

// Milestone 16: a chosen person's lines and the people they know stand out. Made-up sample people only.
test.use({ serviceWorkers: 'block' })
test.slow()

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const map = (page: Page) => page.getByRole('group', { name: 'Map of your people' })
const ball = (page: Page, name: string) => map(page).getByRole('button', { name: new RegExp(`^${name}, `) }).first()

test('tap Lena Berg: her lines light up, the people she knows stand out across circles, Close clears it', async ({ page }) => {
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await makeReal(page) // real people, so the backup reminder shows as before
  await button(page, 'Map').click(); await button(page, 'Later').click()
  await page.waitForTimeout(1500)

  await ball(page, 'Lena Berg').focus(); await page.keyboard.press('Enter')
  const card = page.locator('.sheet')
  await expect(card).toContainText(/Knows \(\d+\)/)
  const n = Number((await card.textContent())!.match(/Knows \((\d+)\)/)![1])
  expect(n).toBeGreaterThan(0)

  const lit = page.locator('svg.map .wire.lit')
  await expect(lit).toHaveCount(n + 1) // everyone she knows, and you
  await expect(page.locator('svg.map .wire.lit.faded')).toHaveCount(0)
  await page.waitForTimeout(1000) // your line fades in
  expect(await lit.evaluateAll((ls) => ls.every((l) => +getComputedStyle(l).opacity > .4))).toBe(true)
  // Everyone she knows and you stand out, and so do the people of her other circle (she is a bridge).
  expect(await page.locator('svg.map .dot3d.near').count()).toBeGreaterThanOrEqual(n + 1)
  await expect(page.locator('svg.map [data-id=me]')).toHaveClass(/near/)
  await expect(page.locator('svg.map .dot3d.near.faded')).toHaveCount(0)
  const circles = await page.locator('svg.map .dot3d.near').evaluateAll((ds) => new Set(ds.filter((d) => d.getAttribute('data-id') !== 'me').map((d) => d.getAttribute('aria-label')?.split(', ')[1])).size)
  expect(circles).toBeGreaterThan(1) // her links reach into more than one circle
  await expect.poll(() => page.locator('svg.map .name.near:not(.gone)').count()).toBeGreaterThan(0)

  await button(page, 'Close').click()
  await expect(lit).toHaveCount(0)
  await expect(page.locator('svg.map .dot3d.near')).toHaveCount(0)
})

test('someone you have lost touch with: their line to you is quiet', async ({ page }) => {
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await makeReal(page) // real people, so the backup reminder shows as before
  await button(page, 'Map').click(); await button(page, 'Later').click()
  await page.waitForTimeout(1500)
  await ball(page, 'Anna Lund').focus(); await page.keyboard.press('Enter')
  await expect(page.locator('svg.map .wire.mine.lit.sleep')).toHaveCount(1)
})
