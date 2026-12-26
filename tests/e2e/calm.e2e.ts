import { expect, test, type Page } from '@playwright/test'
import { makeReal } from './real'

// Stage 1.7: the backup reminder's "Later". Made-up sample people only; no key, so Claude is never contacted.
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
