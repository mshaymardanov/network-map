import { expect, test, type Page } from '@playwright/test'
import { makeReal } from './real'

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })
async function sample(page: Page) {
  page.on('dialog', (d) => d.accept())
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await button(page, 'Load sample people').click()
  await expect(page.getByText('60 people, 5 projects, 12 skills')).toBeVisible()
  await makeReal(page) // real people, so the backup reminder shows as before
  await button(page, 'Map').click()
  await button(page, 'Later').click() // the backup reminder
}
async function byHand(page: Page, skill: string) {
  await button(page, 'Get help with a task').click()
  await page.getByLabel('What do you need help with?').fill('Apply for money for the spring festival')
  await button(page, 'List the skills myself').click()
  await page.getByLabel('Skill', { exact: true }).fill(skill)
}
const writers = (page: Page) => page.getByRole('region', { name: 'Grant writing' }).locator('ul.people > li')

test('grant writing finds the five grant writers as a close match, and the answer is remembered', async ({ page }, info) => {
  const outside: string[] = []
  page.on('request', (r) => { if (!/^(http:\/\/localhost:4173|blob:|data:)/.test(r.url())) outside.push(r.url()) })
  await sample(page)
  await byHand(page, 'Grant writing')
  await expect(button(page, 'Use "Writing grant applications"')).toBeVisible()
  await button(page, 'See who can help').click()
  await page.getByRole('button', { name: 'See the full list' }).click() // the task opens on the map first

  const region = page.getByRole('region', { name: 'Grant writing' })
  await expect(region.getByRole('heading', { name: 'Close match: Writing grant applications' })).toBeVisible()
  await expect(writers(page)).toHaveCount(5)
  await expect(region.getByText('Nobody on your map has this skill yet.')).toHaveCount(0)
  await page.screenshot({ path: info.outputPath('close.png'), fullPage: true })
  await region.getByRole('button', { name: 'Yes, this counts' }).click()
  await expect(region.getByRole('heading', { name: /Close match/ })).toHaveCount(0)
  await expect(region.getByText('Also counts: Writing grant applications')).toBeVisible()
  await expect(region.getByText(/Similar skill: Writing grant applications/).first()).toBeVisible()

  // A new task with other wording: still remembered as a close match, then "No" hides it.
  await page.goto('') // "Later" on the backup reminder is remembered
  await byHand(page, 'writing grants')
  await button(page, 'See who can help').click()
  await page.getByRole('button', { name: 'See the full list' }).click() // the task opens on the map first
  const again = page.getByRole('region', { name: 'writing grants' })
  await expect(again.getByRole('heading', { name: 'Close match: Writing grant applications' })).toBeVisible()
  await again.getByRole('button', { name: 'No, not this' }).click()
  await expect(again.getByText('Nobody on your map has this skill yet.')).toBeVisible()

  // Different words, same meaning: pick it by hand.
  await again.getByLabel('Pick a skill on your map that also counts').selectOption('Writing grant applications')
  await expect(again.getByText('Also counts: Writing grant applications')).toBeVisible()
  await expect(again.getByText('Nobody on your map has this skill yet.')).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(outside).toEqual([])
})

test('Carpentry and Writing songs find no grant writers; Did you mean fills in the existing skill', async ({ page }) => {
  await sample(page)
  await byHand(page, 'Writing songs')
  await expect(button(page, /^Use "/)).toHaveCount(0)
  await page.getByLabel('Skill', { exact: true }).fill('grant applications')
  await button(page, 'Use "Writing grant applications"').click()
  await expect(page.getByLabel('Skill', { exact: true })).toHaveValue('Writing grant applications')
  await page.getByLabel('Skill', { exact: true }).fill('Carpentry')
  await button(page, 'See who can help').click()
  await page.getByRole('button', { name: 'See the full list' }).click() // the task opens on the map first
  const region = page.getByRole('region', { name: 'Carpentry' })
  await expect(region.getByRole('heading', { name: /Close match/ })).toHaveCount(0)
  await expect(region.locator('ul.people > li').first()).toBeVisible()
})
