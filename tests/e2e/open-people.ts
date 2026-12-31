import { expect, type Page } from '@playwright/test'

/** People read by AI start folded to one line: open each one, as pressing "Change" does. */
export async function openPeople(page: Page) {
  await expect(page.getByLabel('Project name').first()).toBeVisible()
  const change = page.getByRole('button', { name: /^Change / })
  while (await change.count()) await change.first().click()
}
