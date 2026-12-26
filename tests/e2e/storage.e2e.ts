import { expect, test, type Page } from '@playwright/test'

// Stage 1.10: the app asks the browser to keep the data only once there is real data, and Settings says what it answered. Made-up names only.
test.use({ serviceWorkers: 'block' })

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const asked = (page: Page) => page.evaluate(() => (window as unknown as { asked: number }).asked)

for (const answer of [true, false]) test(`asks after the first real project, not before; Settings shows the answer (${answer ? 'kept' : 'not kept'})`, async ({ page }) => {
  await page.addInitScript((answer) => { // stands in for the browser's own decision
    const w = window as unknown as { asked: number }; w.asked = 0; let granted = false
    Object.defineProperty(navigator, 'storage', { value: { ...navigator.storage, persist: async () => { w.asked++; granted = answer; return answer }, persisted: async () => granted, estimate: () => navigator.storage.estimate() } })
  }, answer)
  await page.goto('')
  await expect(button(page, 'Add my first project')).toBeVisible()
  expect(await asked(page)).toBe(0) // not at start

  await button(page, 'Look around a sample network').click()
  await expect(page.getByText(/Sample network/)).toBeVisible()
  expect(await asked(page)).toBe(0) // made-up people are not worth keeping

  await button(page, 'Add a project').click()
  await button(page, 'Fill it in myself').click()
  await page.getByLabel('Project name').fill('Choir trip')
  await page.getByLabel('Name', { exact: true }).fill('Olga Test')
  await button(page, 'Save').click()
  await expect(page.getByText('1 person added from Choir trip')).toBeVisible()
  await expect.poll(() => asked(page)).toBe(1)

  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await expect(page.getByText(answer ? 'This browser has agreed to keep your data' : 'This browser may still clear your data', { exact: false })).toBeVisible()
})
