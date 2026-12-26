import { expect, test, type Page } from '@playwright/test'
import { makeReal } from './real'

test.use({ serviceWorkers: 'block', storageState: { cookies: [], origins: [] } }) // a first-time user

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const menu = async (page: Page, name: string) => { await button(page, 'Menu').click(); await button(page, name).click() }
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)

test('guide cards: once each, no skip for a first-time user, back on from Settings', async ({ page }, info) => {
  await page.goto('')
  await button(page, 'Add my first project').click()
  const card = page.getByRole('region', { name: 'Step 1 of 4' })
  await expect(card).toContainText('Start with one project')
  await expect(card).toContainText('Why:')
  await expect(button(page, 'Skip the guide')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('guide.png'), fullPage: true })
  await button(page, 'Got it').click()
  await expect(card).toHaveCount(0)
  await page.reload(); await button(page, 'Add my first project').click()
  await expect(page.getByLabel(/Tell it like you would/)).toBeVisible()
  await expect(card).toHaveCount(0)

  await button(page, 'Map').click(); await menu(page, 'Settings')
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await makeReal(page) // real people, so the backup reminder shows as before
  await button(page, 'Map').click()
  await button(page, 'Later').click() // the backup reminder comes first for someone new with people in the app
  await button(page, 'Get help with a task').click()
  await expect(page.getByRole('region', { name: 'Step 3 of 4' })).toBeVisible()
  await button(page, 'Skip the guide').click() // someone with people in the app may skip it all
  await expect(page.getByRole('region', { name: /Step \d of 4/ })).toHaveCount(0)
  await button(page, 'Map').click(); await button(page, 'Get help with a task').click()
  await expect(page.getByLabel('What do you need help with?')).toBeVisible()
  await expect(page.getByRole('region', { name: /Step \d of 4/ })).toHaveCount(0)

  await button(page, 'Map').click(); await menu(page, 'Settings')
  await button(page, 'Show the guide again').click()
  await button(page, 'Map').click(); await button(page, 'Add a project').click()
  await expect(card).toBeVisible()
  expect(await fits(page)).toBe(true)
})

test('an explanation opens by itself the first time only; the i button opens it again', async ({ page }, info) => {
  await page.goto('')
  await menu(page, 'Settings')
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await button(page, 'Map').click(); await menu(page, 'People')
  await button(page, /Lena Berg/).click()
  const strong = page.getByRole('dialog', { name: 'Bridge' }) // the gold line comes first; the tie is folded away under "More about Lena"
  await expect(strong).toContainText('links two groups')
  await page.waitForTimeout(700) // the card slides in
  await page.screenshot({ path: info.outputPath('explain.png') })
  await expect(strong.getByRole('button', { name: 'Got it' })).toBeFocused()
  await strong.getByRole('button', { name: 'Got it' }).click()
  await expect(strong).toHaveCount(0)
  const i = button(page, 'What is a bridge?')
  await expect(i).toBeFocused() // back where the user was
  const box = (await i.boundingBox())!
  expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44)

  await page.reload() // the app opens on the map again
  await menu(page, 'People'); await button(page, /Lena Berg/).click()
  await expect(page.getByRole('heading', { name: 'Lena Berg' })).toBeVisible()
  const tie = page.getByRole('dialog', { name: 'Strong tie' }) // the bridge is seen already; the tie, beside "Last in touch", explains itself once
  await expect(tie).toBeVisible()
  await expect(strong).toHaveCount(0)
  await tie.getByRole('button', { name: 'Got it' }).click()
  await i.click()
  await expect(strong).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(strong).toHaveCount(0)

  await page.getByText('More about Lena').click()
  await expect(page.getByRole('dialog')).toHaveCount(0) // nothing new under "More about"
  await button(page, 'Edit').click() // the four ratings explain themselves only when tapped
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await fits(page)).toBe(true)
})
