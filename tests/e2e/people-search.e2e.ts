import { expect, test, type Page } from '@playwright/test'

// Stage 1.6: search and filters in People. Made-up sample data only.
test.use({ serviceWorkers: 'block' })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const search = (page: Page) => page.getByLabel('Search by name, skill, circle, project or what they did')
const items = (page: Page) => page.getByRole('main').getByRole('listitem')
async function people(page: Page) {
  await page.goto('')
  await button(page, 'Look around a sample network').click()
  await expect(page.getByText('60 people saved')).toBeVisible()
  await button(page, 'Menu').click()
  await page.getByRole('navigation').getByRole('button', { name: 'People', exact: true }).click()
  await expect(items(page)).toHaveCount(60)
}

test('search by name, skill, circle and project; every word must match', async ({ page }) => {
  await people(page)
  await search(page).fill('  LENA ')
  await expect(items(page)).toHaveText([/Lena Berg/])
  await expect(page.getByText('1 of 60 people')).toBeVisible()
  await search(page).fill('photography')
  await expect(items(page)).toHaveCount(5)
  for (const item of await items(page).all()) await expect(item).toContainText('Photography')
  await search(page).fill('climbing club')
  await expect(items(page)).toHaveCount(7)
  await search(page).fill('pilot') // the Harbour app pilot project: its first five people
  await expect(items(page)).toHaveText([/Dina Marsh/, /Emil Roth/, /Farah Bell/, /Jonas Wick/, /Sana Pohl/])
  await search(page).fill('pilot dina')
  await expect(items(page)).toHaveText([/Dina Marsh/])
  await search(page).fill('nobody here')
  await expect(items(page)).toHaveCount(0)
  await expect(page.getByText('Nobody matches. Try fewer words or another filter.')).toBeVisible()
  await button(page, 'Clear search').click()
  await expect(items(page)).toHaveCount(60)
  await expect(search(page)).toHaveValue('')
})

test('filters for circle, relationship and not in touch for a year; the search stays while a profile is open', async ({ page }) => {
  await people(page)
  await page.getByRole('combobox').first().selectOption({ label: 'Choir' })
  await expect(items(page)).toHaveCount(7) // six in the choir, and Ned Forge from Around town
  await expect(items(page).filter({ hasText: 'Ned Forge' })).toHaveCount(1)
  await page.getByRole('combobox').first().selectOption({ label: 'Any' })
  await page.getByRole('combobox').nth(1).selectOption({ label: 'Friends' })
  await expect(items(page)).toHaveCount(10) // school friends, and Olga and Ben, who are also friends
  await page.getByLabel('Not in touch for a year').check()
  await expect(items(page).filter({ hasText: 'Zoe Lane' })).toHaveCount(1) // no contact for 500 days
  await expect(items(page).filter({ hasText: 'Theo Park' })).toHaveCount(0) // in touch recently
  const friends = await items(page).count()
  await page.getByRole('combobox').nth(1).selectOption({ label: 'Any' })
  await expect.poll(() => items(page).count()).toBeGreaterThan(friends)
  const all = await items(page).count()
  await items(page).first().getByRole('button').click()
  await button(page, 'People').click()
  await expect(page.getByLabel('Not in touch for a year')).toBeChecked()
  await expect(items(page)).toHaveCount(all)
})
