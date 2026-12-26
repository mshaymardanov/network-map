import { expect, test, type Page } from '@playwright/test'
import { makeReal } from './real'

test.use({ serviceWorkers: 'block' })

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)

test('projects together: newest first with dates, role and skills; a project opens and leads to the others', async ({ page }, info) => {
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await makeReal(page) // real people, so the backup reminder shows as before
  await button(page, 'Map').click(); await button(page, 'Later').click()
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await button(page, /^Lena Berg/).click()

  const together = page.locator('.profilecard .entry').filter({ hasText: /Spring open day|Office move/ })
  await expect(together).toHaveCount(2) // both projects, newest first, each with its dates
  await expect(together.nth(0)).toContainText('Spring open day')
  await expect(together.nth(1)).toContainText('Feb 2025')
  await button(page, 'See all projects together').click()
  await expect(page.getByRole('heading', { name: 'Projects with Lena Berg' })).toBeVisible()
  const rows = page.getByRole('listitem')
  await expect(rows).toHaveCount(2)
  await expect(rows.nth(0)).toContainText('Spring open day')
  await expect(rows.nth(0)).toContainText('Lead')
  await expect(rows.nth(0)).toContainText('Skills used: ')
  await expect(rows.nth(1)).toContainText('Office move')
  await expect(rows.nth(1)).toContainText('Feb 2025')
  expect(await fits(page)).toBe(true)
  await page.screenshot({ path: info.outputPath('together.png'), fullPage: true })

  await rows.nth(1).getByRole('button').click()
  await expect(page.getByRole('heading', { name: 'Office move' })).toBeVisible()
  await expect(page.getByText('Moving the whole team to a new floor')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Who took part' })).toBeVisible()
  expect(await fits(page)).toBe(true)
  await page.screenshot({ path: info.outputPath('project.png'), fullPage: true })

  await button(page, 'Projects together').click() // back
  await expect(page.getByRole('heading', { name: 'Projects with Lena Berg' })).toBeVisible()
  await rows.nth(1).getByRole('button').click()
  await button(page, 'Ben Okafor').click()
  await expect(page.getByRole('heading', { name: 'Ben Okafor' })).toBeVisible()
})

test('someone with no projects has no button', async ({ page }) => {
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await button(page, 'Add a person').click()
  await page.getByLabel('Name', { exact: true }).fill('Olga Test')
  await button(page, 'Save').click()
  await expect(page.getByRole('heading', { name: 'Olga Test' })).toBeVisible()
  await expect(page.getByText('No projects yet.')).toBeVisible()
  await expect(button(page, 'See all projects together')).toHaveCount(0)
})
