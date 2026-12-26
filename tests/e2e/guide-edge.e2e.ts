import { expect, test, type Page } from '@playwright/test'
import { makeReal } from './real'

// Someone who skipped the guide cards but has seen no explanation yet.
const fresh = (state: object) => ({ cookies: [], origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'network-map-guide', value: JSON.stringify(state) }] }] })
test.use({ serviceWorkers: 'block', storageState: fresh({ skipped: true, steps: [], terms: [] }) })

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const menu = async (page: Page, name: string) => { await button(page, 'Menu').click(); await button(page, name).click() }
const sample = async (page: Page) => {
  await page.goto('')
  await menu(page, 'Settings')
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await makeReal(page) // real people, so the backup reminder shows as before
  await button(page, 'Map').click()
  await button(page, 'Later').click()
}
const tap = async (page: Page, name: string | RegExp) => {
  const ball = page.getByRole('group', { name: 'Map of your people' }).getByRole('button', { name }).first()
  await page.waitForTimeout(900)
  const box = (await ball.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}
const overlap = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)) / (b.width * b.height)

test('the four ratings keep their names, open no explanation by themselves, and tapping their words opens none', async ({ page }) => {
  await page.goto('')
  await menu(page, 'People')
  await button(page, 'Add a person').click()
  for (const name of ['Time together', 'How close you feel', 'Trust and sharing', 'Helping each other']) await expect(page.getByRole('radiogroup', { name })).toHaveCount(1)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.locator('.scale .named', { hasText: 'Time together' }).click({ position: { x: 5, y: 5 } })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await button(page, 'What is a time score?').click()
  await expect(page.getByRole('dialog', { name: 'Time score' })).toBeVisible()
})

test('an explanation opening by itself does not cover the person card the user just opened on the map', async ({ page }) => {
  await sample(page)
  await tap(page, 'Lena Berg, Work')
  const card = page.getByRole('region', { name: 'Lena Berg' })
  const explain = page.getByRole('dialog')
  await expect(explain).toBeVisible()
  await page.waitForTimeout(500)
  expect(overlap((await explain.boundingBox())!, (await card.boundingBox())!)).toBeLessThan(0.2)
})

test('Escape closes only the explanation, not the map card under it', async ({ page }) => {
  await sample(page)
  await tap(page, 'Lena Berg, Work')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('region', { name: 'Lena Berg' })).toBeVisible()
})

test('only one explanation at a time, also when the user taps another i button', async ({ page }) => {
  await sample(page)
  await tap(page, 'Lena Berg, Work') // bridge and strong tie: the bridge, first on the card, opens by itself
  await expect(page.getByRole('dialog', { name: 'Bridge' })).toBeVisible()
  const lena = page.getByRole('region', { name: 'Lena Berg' })
  await lena.getByText('More about Lena').focus(); await page.keyboard.press('Enter') // the tie is folded away under it
  await lena.getByRole('button', { name: /strong tie/i }).focus() // the dialog does not keep focus in, so Tab gets here
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toHaveCount(1)
})

test('with storage blocked, an explanation does not come back on every visit to the screen', async ({ page }) => {
  await sample(page)
  await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') } })
  await menu(page, 'People'); await button(page, /Anna Lund/).click() // dormant: the flag explains itself
  const d = page.getByRole('dialog')
  await expect(d).toBeVisible()
  await d.getByRole('button', { name: 'Got it' }).click()
  await button(page, 'People').click()
  await button(page, /Anna Lund/).click() // her second term (tie, then dormant flag) opens now: one at a time
  await expect(d).toBeVisible()
  await d.getByRole('button', { name: 'Got it' }).click()
  await button(page, 'People').click()
  await button(page, /Anna Lund/).click()
  await expect(page.getByRole('heading', { name: 'Anna Lund' })).toBeVisible()
  await page.waitForTimeout(300)
  await expect(d).toHaveCount(0)
})

test('every i button is at least 44 px, fits at 320 px, and the explanation reads in dark mode', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await sample(page)
  await menu(page, 'People'); await button(page, /Anna Lund/).click() // dormant and strong
  const d = page.getByRole('dialog')
  await expect(d).toBeVisible()
  const box = (await d.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(320)
  const [fg, bg] = await d.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor])
  expect(fg).not.toBe(bg)
  await d.getByRole('button', { name: 'Got it' }).click()
  await page.getByText('More about Anna').click() // the tie's i button is folded away under it
  for (const i of await page.locator('button.info').all()) {
    const b = (await i.boundingBox())!
    expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(44)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
