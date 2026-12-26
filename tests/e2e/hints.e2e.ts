import { expect, test, type Page } from '@playwright/test'
import { makeReal } from './real'

// Help and hints. Made-up sample people only; no key, so Claude is never contacted.
const guide = (state: object) => ({ cookies: [], origins: [{ origin: 'http://localhost:4173', localStorage: [{ name: 'network-map-guide', value: JSON.stringify(state) }] }] })
test.use({ serviceWorkers: 'block', storageState: guide({}) }) // hints on, nothing seen yet

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const menu = async (page: Page, name: string) => { await button(page, 'Menu').click(); await button(page, name).click() }
const tip = (page: Page) => page.locator('.tip')
const seen = (page: Page) => page.waitForTimeout(1700) // a hint counts as seen after 1.5 s on screen
const overlap = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y))
async function real(page: Page) {
  await page.goto('')
  await menu(page, 'Settings')
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await makeReal(page)
  await button(page, 'Map').click()
  await button(page, 'Later').click() // the backup reminder comes first
}

test('a hint shows once, at most one each time the app is opened, and can be closed', async ({ page }) => {
  await page.goto('')
  await button(page, 'Add my first project').click()
  await expect(tip(page)).toHaveText(/Start with one project from this year/)
  await expect(tip(page)).toHaveCount(1)
  await button(page, 'Close hint').click()
  await expect(tip(page)).toHaveCount(0)
  await button(page, 'Map').click(); await button(page, 'Look around a sample network').click()
  await menu(page, 'Tasks'); await button(page, 'Get help with a task').click()
  await expect(page.getByLabel('What do you need help with?')).toBeVisible()
  await expect(tip(page)).toHaveCount(0) // one hint already showed since the app was opened
  await page.reload() // nothing typed, so the app opens on the map
  await menu(page, 'Tasks'); await button(page, 'Get help with a task').click()
  await expect(tip(page)).toHaveText(/Type the task in plain words/)
  await seen(page)
  await page.reload(); await menu(page, 'Projects'); await button(page, 'Add a project').click()
  await expect(page.getByLabel(/Tell it like you would/)).toBeVisible()
  await expect(tip(page)).toHaveCount(0) // already shown once
})

test('the sample network has three things to try; they tick themselves, and the list can be closed for good', async ({ page }) => {
  await page.goto('')
  await button(page, 'Look around a sample network').click()
  const list = page.locator('.checklist')
  await expect(list.locator('summary')).toHaveText('Things to try: 0 of 3 done')
  await list.locator('summary').click() // folded at first
  await expect(list).toContainText('Open a profile')
  await expect(tip(page)).toHaveCount(0) // no map hints while the sample is open
  const lena = page.getByRole('group', { name: 'Map of your people' }).getByRole('button', { name: /^Lena Berg, / }).first()
  await lena.focus(); await page.keyboard.press('Enter') // Lena links two circles
  await expect(page.getByRole('region', { name: 'Lena Berg' })).toBeVisible()
  await expect(list.locator('summary')).toHaveText('Things to try: 2 of 3 done')
  await expect(list.locator('li.done')).toHaveCount(2)
  await page.getByRole('region', { name: 'Lena Berg' }).getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Close the list' }).click()
  await expect(list).toHaveCount(0)
  await page.reload()
  await expect(button(page, 'Remove sample')).toBeVisible()
  await expect(list).toHaveCount(0)
})

test('map hints: one at a time, never over the main buttons, done once the feature is used; Settings turns them off and on', async ({ page }, info) => {
  await real(page)
  const hint = tip(page)
  await expect(hint).toHaveText(/Tap a gold ring/)
  await page.screenshot({ path: info.outputPath('bridge-hint.png') })
  const box = (await hint.boundingBox())!
  for (const b of await page.locator('.home .actions button').all()) expect(overlap(box, (await b.boundingBox())!)).toBe(0)
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width)
  expect(Math.min(...Object.values((await button(page, 'Close hint').boundingBox())!).slice(2))).toBeGreaterThanOrEqual(44)
  await seen(page)
  await page.reload()
  await expect(hint).toHaveText(/Drag a person onto another circle/) // the next one, on the next visit
  await seen(page)
  await page.reload()
  await expect(hint).toHaveText(/Save a backup in Settings/) // the sample has who-knows-whom, so that hint is not needed
  await seen(page)
  await page.reload()
  await expect(button(page, 'Add a project')).toBeVisible()
  await page.waitForTimeout(500)
  await expect(hint).toHaveCount(0) // all shown

  await menu(page, 'Settings')
  await page.getByLabel('Show hints').uncheck()
  await button(page, 'Show all hints again').click()
  await expect(page.getByText('The hints and the sample checklist will show again.')).toBeVisible()
  await button(page, 'Map').click()
  await page.waitForTimeout(500)
  await expect(hint).toHaveCount(0) // off
  await menu(page, 'Settings'); await page.getByLabel('Show hints').check()
  await page.reload()
  await expect(hint).toHaveText(/Tap a gold ring/)
  await page.getByRole('group', { name: 'Map of your people' }).getByRole('button', { name: /^Lena Berg, / }).first().focus()
  await page.keyboard.press('Enter') // using it: the hint is done
  await expect(page.getByRole('region', { name: 'Lena Berg' })).toBeVisible()
  await page.reload()
  await expect(hint).toHaveText(/Drag a person/)
})

test('Help: seven topics in short steps, with a search', async ({ page }, info) => {
  await page.goto('')
  await menu(page, 'Help')
  await expect(page.getByRole('heading', { name: 'Help', level: 1 })).toBeVisible()
  const topics = page.locator('details.leaf')
  await expect(topics).toHaveCount(7)
  for (const t of await topics.all()) expect(await t.locator('li').count()).toBeLessThanOrEqual(5)
  await page.getByRole('heading', { name: 'Install on iPhone' }).click()
  await expect(page.getByText(/Add to Home Screen/)).toBeVisible()
  await page.getByLabel('Search the help').fill('password')
  await expect(topics).toHaveCount(1)
  await expect(topics.first()).toContainText('Back up and restore')
  await expect(page.getByText(/lock the file with a password/)).toBeVisible() // opened while searching
  await page.screenshot({ path: info.outputPath('help.png'), fullPage: true })
  await page.getByLabel('Search the help').fill('zebra')
  await expect(page.getByText('Nothing found. Try another word.')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('empty pages say what belongs there, then offer one button', async ({ page }) => {
  await page.goto('')
  for (const [screen, text, action] of [['Projects', 'A project is something you did with others', 'Add a project'], ['People', 'Everyone from your projects shows here', 'Add a person'], ['Tasks', 'Here you keep the things you asked for help with', 'Get help with a task']]) {
    await menu(page, screen)
    const words = page.getByText(text)
    await expect(words).toBeVisible()
    const start = button(page, action)
    expect((await start.boundingBox())!.y).toBeGreaterThan((await words.boundingBox())!.y)
    await button(page, 'Map').click()
  }
})

test('the hint for checking what was found shows on the check screen, and never as a second hint in the same opening', async ({ page }) => {
  const answer = JSON.stringify({ projects: [{ name: 'Autumn workshop', description: 'Two days of repair', start: '2025-09-01', end: '2025-09-30',
    people: [{ name: 'Ada Test', organisation: 'Repair club', relationship: 'community', role: 'Host', example: 'Ran it', skills: [{ label: 'Running workshops', level: 4, example: 'Ran both days' }] }] }] })
  const read = async () => {
    await page.getByLabel(/Tell it like you would tell a friend/).fill('In autumn I ran a repair workshop with Ada Test.')
    await button(page, 'Copy for my AI chat').click()
    await page.getByLabel('Paste the answer').fill(answer)
    await button(page, 'Read the answer').click()
    await expect(page.getByLabel('Project name')).toHaveValue('Autumn workshop')
  }
  await page.goto('')
  await button(page, 'Add my first project').click()
  await expect(tip(page)).toHaveText(/Start with one project/) // this opening's hint
  await seen(page)
  await read()
  await expect(tip(page)).toHaveCount(0) // not a second one now
  await seen(page)
  await page.reload() // the next opening: the check screen comes back from the draft
  await expect(page.getByLabel('Project name')).toHaveValue('Autumn workshop')
  await expect(tip(page)).toHaveText(/Concrete skills let the app find the right person/)
  await seen(page)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('network-map-guide')!).hints)).toEqual(expect.arrayContaining(['addProject', 'check']))
})

test('on a phone the map hint goes by itself after 8 seconds, as the map may have no room for it', async ({ page }) => {
  test.skip(page.viewportSize()!.width >= 640, 'phones only')
  await real(page)
  await expect(tip(page)).toHaveText(/Tap a gold ring/)
  await page.waitForTimeout(8500)
  await expect(tip(page)).toHaveCount(0)
})
