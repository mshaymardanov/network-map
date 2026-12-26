import { expect, test, type Page } from '@playwright/test'
import { makeReal } from './real'

// "Ask Lena" on a profile starts a task for her. Made-up sample people only; no key, so Claude is never contacted.
test.use({ serviceWorkers: 'block' })

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const menu = async (page: Page, name: string) => { await button(page, 'Menu').click(); await button(page, name).click() }
/** A task typed by hand, without Claude, then saved. */
async function byHand(page: Page, text: string, skill: string) {
  await expect(page.getByRole('heading', { name: 'Get help with a task', level: 1 })).toBeVisible()
  await page.getByLabel('What do you need help with?').fill(text)
  await button(page, 'List the skills myself').click()
  await page.getByLabel('Skill', { exact: true }).fill(skill)
  await button(page, 'See who can help').click()
}

test('Ask Lena: a task she can help with goes straight to the ask; one she cannot help with shows who can', async ({ page }) => {
  await page.goto('')
  await menu(page, 'Settings')
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await makeReal(page) // real people, so the backup reminder shows as before
  await button(page, 'Map').click(); await button(page, 'Later').click()

  // From the map panel: Lena is good at Photography in the sample.
  await page.getByRole('group', { name: 'Map of your people' }).getByRole('button', { name: /^Lena Berg, / }).first().focus()
  await page.keyboard.press('Enter')
  await page.getByRole('region', { name: 'Lena Berg' }).getByRole('button', { name: 'Ask Lena', exact: true }).click()
  await byHand(page, 'Photos for a small book launch', 'Photography')
  await expect(page.getByRole('heading', { name: 'Ask for help', level: 1 })).toBeVisible()
  await expect(page.getByLabel('Your message')).toHaveValue(/^Hi Lena,/)
  await expect(page.getByRole('heading', { name: 'Lena Berg', level: 2 })).toBeVisible()
  await button(page, 'Task').click() // Back goes to the task that was just saved
  await expect(page.getByText('Photos for a small book launch')).toBeVisible()
  await button(page, 'Tasks').click(); await button(page, 'Map').click()

  // From the full page: nobody has told the app Lena can do carpentry.
  await menu(page, 'People'); await button(page, /^Lena Berg/).click()
  await expect(page.getByRole('heading', { name: 'Lena Berg', level: 1 })).toBeVisible()
  await button(page, 'Ask Lena').click()
  await byHand(page, 'Fix the shed door', 'Carpentry')
  await expect(page.getByRole('heading', { name: 'Task', level: 1 })).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('This person is not among the matches for this task yet. Here is who can help.')
  await expect(page.getByRole('region', { name: 'Carpentry' }).getByRole('listitem').first()).toBeVisible() // the people who do have it
  await expect(page.getByRole('region', { name: 'Carpentry' })).not.toContainText('Lena Berg')
})
