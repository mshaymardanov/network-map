import { expect, test, type Page } from '@playwright/test'

// Stage 1.9: small fixes. Made-up sample people only.
test.use({ serviceWorkers: 'block' })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test.describe('the manual project form', () => {
  // The guide is on: step 1 seen, step 2 not yet.
  test.use({ storageState: { cookies: [], origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'network-map-guide', value: JSON.stringify({ skipped: false, steps: [1], terms: ['strong', 'weak', 'dormant', 'secondDegree', 'bridge', 'referral'] }) }] }] } })
  test('says "Fill in your project", not "Check what was found"', async ({ page }) => {
    await page.goto('')
    await button(page, 'Add my first project').click()
    await button(page, 'Fill it in myself').click()
    await expect(page.getByText(/^Fill in your project/)).toBeVisible()
    await expect(page.getByText(/Check what was found/)).toHaveCount(0) // neither the hint nor the guide card for step 2
    await expect(page.getByLabel('Project name')).toBeVisible()
  })
})

test('"Delete all people and projects" asks in the app, offers a backup first, and Cancel keeps everything', async ({ page }) => {
  const popups: string[] = []
  page.on('dialog', (d) => { popups.push(d.message()); d.dismiss() })
  // The share sheet can't be driven in a test, so use the download path everywhere.
  await page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }) })
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await button(page, 'Load sample people').click()
  await expect(page.getByText('60 people, 5 projects, 12 skills')).toBeVisible()

  await button(page, 'Delete all people and projects').click()
  const ask = page.getByRole('group', { name: 'Delete all people and projects' })
  await expect(ask).toContainText('Only a backup can bring them back.')
  await expect(ask.getByRole('button', { name: 'Save a backup first' })).toBeFocused()
  const [download] = await Promise.all([page.waitForEvent('download'), ask.getByRole('button', { name: 'Save a backup first' }).click()])
  expect(download.suggestedFilename()).toMatch(/\.json$/)
  await expect(page.getByText('Backup file created')).toBeVisible()
  await expect(ask).toBeVisible() // still asking

  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(ask).toHaveCount(0)
  await expect(page.getByText('60 people, 5 projects, 12 skills')).toBeVisible()

  await button(page, 'Delete all people and projects').click()
  await ask.getByRole('button', { name: 'Delete everything' }).click()
  await expect(page.getByText('0 people, 0 projects, 0 skills')).toBeVisible()
  await expect(page.getByText('All people, projects and tasks are deleted.')).toBeVisible()
  expect(popups).toEqual([]) // no browser pop-up at any point
})
