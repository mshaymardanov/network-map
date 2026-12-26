import { expect, test, type Page } from '@playwright/test'
import { makeReal } from './real'

// Stage 1.7: calmer pop-ups. Made-up sample people only; no key, so Claude is never contacted.
test.use({ serviceWorkers: 'block' })

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const reminder = (page: Page) => page.getByText('Time for a backup')
async function real(page: Page) {
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await makeReal(page)
  await button(page, 'Map').click()
}

test('"Later" on the backup reminder lasts over a reload, and the reminder is back after 7 days', async ({ page }) => {
  await real(page)
  await expect(reminder(page)).toBeVisible()
  await button(page, 'Later').click()
  await expect(reminder(page)).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('60 people saved')).toBeAttached()
  await expect(button(page, 'Add a project')).toBeVisible()
  await expect(reminder(page)).toHaveCount(0)
  // Eight days later (the time is moved back in storage rather than waiting).
  await page.evaluate(() => {
    const s = JSON.parse(localStorage.getItem('network-map-settings')!)
    s.backupLater.at = new Date(Date.now() - 8 * 864e5).toISOString()
    localStorage.setItem('network-map-settings', JSON.stringify(s))
  })
  await page.reload()
  await expect(reminder(page)).toBeVisible()
})

test('"Later", then 10 new people: the reminder is back before the week is over', async ({ page }) => {
  await real(page)
  await button(page, 'Later').click()
  await page.evaluate(() => { // as if "Later" was pressed with 50 people, so the 60 now are 10 more
    const s = JSON.parse(localStorage.getItem('network-map-settings')!)
    s.backupLater.people = 50
    localStorage.setItem('network-map-settings', JSON.stringify(s))
  })
  await page.reload()
  await expect(reminder(page)).toBeVisible()
})

test.describe('guide card and explanation', () => {
  // Only the last guide card and "weak tie" are still new.
  test.use({ storageState: { cookies: [], origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'network-map-guide', value: JSON.stringify({ skipped: false, steps: [1, 2, 3], terms: ['strong', 'dormant', 'secondDegree', 'bridge', 'referral'] }) }] }] } })
  test('never two explanations at once: on the ask page the guide card comes first, the tie explanation on a later visit', async ({ page }) => {
  await real(page)
  await button(page, 'Later').click()
  await button(page, 'Get help with a task').click()
  await page.getByLabel('What do you need help with?').fill('Plan the budget for the club')
  await button(page, 'List the skills myself').click()
  await page.getByLabel('Skill', { exact: true }).fill('Budgeting')
  await button(page, 'See who can help').click()
  const dialog = page.getByRole('dialog')
  if (await dialog.count()) await dialog.getByRole('button', { name: 'Got it' }).click() // the task page may explain its own terms
  await button(page, 'Ask Oskar').click()
  await expect(page.getByRole('region', { name: /Step 4 of 4/ })).toBeVisible()
  await page.waitForTimeout(500)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('region', { name: /Step 4 of 4/ }).getByRole('button', { name: 'Got it' }).click()
  await button(page, 'Task').click()
  await button(page, 'Ask Oskar').click() // a later visit: now the explanation opens by itself
  await expect(page.getByRole('dialog', { name: 'Weak tie' })).toBeVisible()
})
})
