/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import { makeReal } from './real'

test('load sample, back up, delete, restore', async ({ page }, info) => {
  const outside: string[] = []
  page.on('request', (r) => { if (!/^(http:\/\/localhost:4173|blob:|data:)/.test(r.url())) outside.push(r.url()) })
  page.on('dialog', (d) => d.accept())
  // The share sheet can't be driven in a test, so use the download path everywhere.
  await page.addInitScript(() => { Object.defineProperty(navigator, 'canShare', { value: undefined }) })
  await page.goto('')
  await page.screenshot({ path: info.outputPath('home.png') })
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByText('Advanced: use a Claude API key').click()
  await page.getByLabel('Your Claude API key').fill('sk-test-secret')
  await page.getByRole('button', { name: 'Load sample people' }).click()
  await expect(page.getByText('60 people, 5 projects, 12 skills')).toBeVisible()

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Save a backup' }).click()])
  const file = info.outputPath('backup.json')
  await download.saveAs(file)
  expect(readFileSync(file, 'utf8')).not.toContain('sk-test-secret')

  await page.getByRole('button', { name: 'Delete all people and projects' }).click(); await page.getByRole('button', { name: 'Delete everything' }).click()
  await expect(page.getByText('0 people, 0 projects, 0 skills')).toBeVisible()
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('nope') })
  await expect(page.getByText('not a Network Map backup')).toBeVisible()
  await page.getByLabel('Restore a backup').setInputFiles(file)
  await expect(page.getByText('60 people, 5 projects, 12 skills')).toBeVisible()
  await page.screenshot({ path: info.outputPath('settings.png'), fullPage: true })

  await page.reload()
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await expect(page.getByLabel('Your Claude API key')).toHaveValue('sk-test-secret')
  await expect(page.getByText('60 people, 5 projects, 12 skills')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(outside).toEqual([])
})

test('backup reminder shows until later, theme and colours are kept', async ({ page }, info) => {
  await page.goto('')
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByLabel('Light or dark').selectOption('dark')
  await page.getByLabel('Work').fill('#ff00aa')
  await page.getByRole('button', { name: 'Load sample people' }).click()
  await expect(page.getByText('60 people')).toBeVisible()
  await makeReal(page) // real people need a backup; the sample alone does not
  await page.screenshot({ path: info.outputPath('settings-dark.png'), fullPage: true })
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark')
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue('--work'))).toBe('#ff00aa')
  await expect(page.getByText('Time for a backup')).toBeVisible()
  await page.screenshot({ path: info.outputPath('reminder.png') })
  await page.getByRole('button', { name: 'Later' }).click()
  await expect(page.getByRole('button', { name: 'Add a project' })).toBeVisible()
})
