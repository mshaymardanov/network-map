import { expect, test, type Page } from '@playwright/test'

// Stage 1.5: Projects in the menu. Made-up sample data only.
test.use({ serviceWorkers: 'block' })

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const map = (page: Page) => page.getByRole('group', { name: 'Map of your people' })
const faded = (page: Page, name: string) => map(page).getByRole('button', { name: new RegExp(`^${name}, `) }).evaluate((e) => e.classList.contains('faded'))
async function projects(page: Page) {
  await page.goto('')
  await button(page, 'Look around a sample network').click()
  await expect(page.getByText('60 people saved')).toBeVisible()
  await button(page, 'Menu').click()
  await page.getByRole('navigation').getByRole('button', { name: 'Projects', exact: true }).click()
}

test('newest first with dates and people; empty list says so', async ({ page }) => {
  await projects(page)
  const items = page.getByRole('main').getByRole('listitem')
  await expect(items).toHaveText([/Harbour app pilot/, /Spring open day/, /Climbing wall repair/, /Office move/, /Winter concert/])
  await expect(items.first()).toContainText(/Jan 2026 to Sept? 2026 · 5 people/) // browsers write September differently
  await button(page, 'Map').click()
  await button(page, 'Remove sample').click()
  await button(page, 'Menu').click()
  await page.getByRole('navigation').getByRole('button', { name: 'Projects', exact: true }).click()
  await expect(page.getByText('Your projects will be listed here, newest first.')).toBeVisible()
  await button(page, 'Add a project').click()
  await expect(page.getByRole('heading', { name: 'Add a project' })).toBeVisible()
})

test('open to edit: name, description and dates; checks, cancel, and back to Projects', async ({ page }) => {
  await projects(page)
  await button(page, /Spring open day/).click()
  await button(page, 'Edit').click()
  await page.getByLabel('Project name').fill('  ')
  await button(page, 'Save').click()
  await expect(page.getByRole('alert')).toHaveText('Give each project you want to save a name.')
  await page.getByLabel('Project name').fill('Spring fair')
  await page.getByLabel('Started').fill('2026-06-01')
  await button(page, 'Save').click()
  await expect(page.getByRole('alert')).toHaveText(/end/i)
  await page.getByLabel('Started').fill('2026-03-01')
  await page.getByLabel('What it was').fill('A fair for the neighbours.')
  await button(page, 'Save').click()
  await expect(page.getByRole('heading', { name: 'Spring fair' })).toBeVisible()
  await expect(page.getByText('A fair for the neighbours.')).toBeVisible()
  await button(page, 'Edit').click()
  await page.getByLabel('Project name').fill('Not kept')
  await button(page, 'Cancel').click()
  await expect(page.getByRole('heading', { name: 'Spring fair' })).toBeVisible()
  await button(page, 'Projects').click()
  await expect(page.getByRole('main').getByRole('listitem').nth(1)).toContainText('Spring fair')
  await page.reload() // saved on the device
  await button(page, 'Menu').click()
  await page.getByRole('navigation').getByRole('button', { name: 'Projects', exact: true }).click()
  await expect(page.getByText('Spring fair')).toBeVisible()
})

test('Show on map highlights its people, the card closes, and the map is normal again', async ({ page }) => {
  await projects(page)
  await button(page, /Spring open day/).click()
  await button(page, 'Show on map').click()
  const card = page.getByRole('region', { name: 'Spring open day' })
  await expect(card).toContainText('5 people')
  await expect.poll(() => faded(page, 'Ben Okafor')).toBe(false) // took part
  await expect.poll(() => faded(page, 'Milo Harp')).toBe(true) // did not
  await card.getByRole('button', { name: 'Close' }).click()
  await expect(card).toHaveCount(0)
  await expect.poll(() => faded(page, 'Milo Harp')).toBe(false)
  await expect(button(page, 'Add a project')).toBeVisible()
})
