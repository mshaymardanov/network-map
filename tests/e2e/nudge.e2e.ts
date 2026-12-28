import { expect, test, type Page } from '@playwright/test'
import { makeReal } from './real'

// Milestone 17: one reconnect nudge a week, not in the first week. Made-up sample people only.
test.use({ serviceWorkers: 'block' })
test.slow()

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const card = (page: Page) => page.getByRole('region', { name: /^Get back in touch with / })
const DAY = 24 * 3600 * 1000

test('no nudge in the first week; then one card with a reason; Later, Not this week and I got in touch', async ({ page }) => {
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await makeReal(page) // real people, so the backup reminder shows as before
  await button(page, 'Map').click(); await button(page, 'Later').click()
  await expect(button(page, 'Add a project')).toBeVisible()
  await page.waitForTimeout(1000) // let the nudge load, so 'none' is real
  await expect(card(page)).toHaveCount(0) // first week

  await page.clock.setFixedTime(Date.now() + 8 * DAY)
  await page.goto('')
  await button(page, 'Later').click() // the backup reminder comes first
  await expect(card(page)).toBeVisible()
  await expect(card(page)).toContainText(/They were working on|They know people in|They could introduce you to|longer than usual/)
  await expect(card(page)).toContainText('Last in touch')
  await expect(button(page, 'Add a project')).toHaveCount(0)
  const name = (await card(page).getByRole('heading').textContent())!.replace(/^Get back in touch with |\?$/g, '')

  await button(page, 'Later').click() // until the app is opened again
  await expect(card(page)).toHaveCount(0)
  await expect(button(page, 'Add a project')).toBeVisible()
  await page.reload() // "Later" on the backup reminder is remembered
  await expect(card(page).getByRole('heading')).toHaveText(`Get back in touch with ${name}?`) // the same person all week

  await button(page, 'Open their page').click()
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
  await button(page, 'Map').click()
  await button(page, 'Close').click() // their card on the map, then the nudge is back

  await button(page, 'I got in touch').click()
  await expect(card(page)).toHaveCount(0)
  await page.reload() // "Later" on the backup reminder is remembered
  await page.waitForTimeout(1000)
  await expect(card(page)).toHaveCount(0) // one a week
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await page.getByRole('link', { name: new RegExp(name) }).or(page.getByRole('button', { name: new RegExp(name) })).first().click()
  await expect(page.getByText(/Last in touch \d/)).toContainText(String(await page.evaluate(() => new Date().getFullYear()))) // the page clock, which may be in next year

  await page.clock.setFixedTime(Date.now() + 16 * DAY) // the next week: an introduction, taking turns
  await page.goto(''); await button(page, 'Later').click()
  const intro = page.getByRole('region', { name: 'Introduce Lena Berg and Sana Pohl?' })
  await expect(intro).toBeVisible()
  await expect(intro).toContainText('Lena Berg is working on: Looking for a venue')
  await expect(intro).toContainText('Sana Pohl knows about Event venues.')
  await expect(button(page, 'Open their page')).toHaveCount(0)
  await button(page, 'I introduced them').click()
  await expect(intro).toHaveCount(0)
  await page.reload() // "Later" on the backup reminder is remembered
  await expect(intro).toHaveCount(0)
  await page.getByRole('group', { name: 'Map of your people' }).getByRole('button', { name: /^Lena Berg, / }).first().focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.sheet')).toContainText('Knows (13)') // 12 before, now Sana too

  await page.clock.setFixedTime(Date.now() + 24 * DAY)
  await page.goto(''); await button(page, 'Later').click()
  await expect(card(page)).toBeVisible()
  await expect(card(page).getByRole('heading')).not.toHaveText(`Get back in touch with ${name}?`) // somebody else
  await button(page, 'Not this week').click()
  await expect(card(page)).toHaveCount(0)
  await page.reload() // "Later" on the backup reminder is remembered
  await page.waitForTimeout(1000)
  await expect(card(page)).toHaveCount(0)
})
