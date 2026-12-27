import { expect, test, type Page } from '@playwright/test'

// Stage 1.3 "First launch": the empty map's two choices and the made-up sample network. Made-up names only.
test.use({ serviceWorkers: 'block' })

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const bar = (page: Page) => page.getByRole('status').filter({ hasText: 'Sample network: everyone here is made up.' })
const hint = (page: Page) => page.getByText('Your map will grow here as you add projects.')
const note = (page: Page) => page.getByText('Saving removes the sample network first, with any tasks you tried on it, so your own people are never mixed with made-up ones.')
const reminder = (page: Page) => page.getByText('Time for a backup')
const map = (page: Page) => page.getByRole('group', { name: 'Map of your people' })
type Box = { x: number; y: number; width: number; height: number }
const overlaps = (a: Box, b: Box) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** Notes whether `text` is ever put on the page, even for a moment. Read it with `seen(page)`. */
const watch = (page: Page, text: string) => page.addInitScript((text) => {
  const w = window as unknown as { seen: boolean }
  w.seen = false
  // Looks at what each change added or removed, since a node can come and go before the observer runs.
  // A text node can also be changed twice in a row, so earlier values count too.
  new MutationObserver((changes) => { for (const c of changes) for (const t of [c.oldValue, ...[c.target, ...c.addedNodes, ...c.removedNodes].map((n) => n.textContent)]) if (t?.includes(text)) w.seen = true })
    .observe(document, { childList: true, subtree: true, characterData: true, characterDataOldValue: true })
}, text)
const seen = (page: Page) => page.evaluate(() => (window as unknown as { seen: boolean }).seen)

async function lookAround(page: Page) {
  await page.goto('')
  await button(page, 'Look around a sample network').click()
  await expect(bar(page)).toBeVisible()
  await expect(page.getByText('60 people saved')).toBeVisible()
}

test('empty map: both first choices, and the hint covers neither "You" nor the buttons', async ({ page }, info) => {
  await watch(page, 'Get help with a task')
  await page.goto('')
  const add = button(page, 'Add my first project'), look = button(page, 'Look around a sample network')
  await expect(add).toBeVisible(); await expect(look).toBeVisible()
  await expect(button(page, 'Get help with a task')).toHaveCount(0)
  expect(await seen(page), 'the usual buttons flash before the first choices').toBe(false)
  await expect(hint(page)).toBeVisible()
  await expect(bar(page)).toHaveCount(0)
  await page.waitForTimeout(800) // the map settles
  await page.screenshot({ path: info.outputPath('empty.png') })
  const h = (await hint(page).boundingBox())!, me = (await page.locator('svg.map [data-id=me]').boundingBox())!
  const a = (await add.boundingBox())!, l = (await look.boundingBox())!
  const { width, height } = page.viewportSize()!
  for (const b of [h, a, l]) expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height, JSON.stringify(b)).toBe(true)
  expect(overlaps(h, me), `hint ${JSON.stringify(h)} you ${JSON.stringify(me)}`).toBe(false)
  expect(overlaps(h, a), `hint ${JSON.stringify(h)} add ${JSON.stringify(a)}`).toBe(false)
  expect(overlaps(h, l), `hint ${JSON.stringify(h)} look ${JSON.stringify(l)}`).toBe(false)
  expect(overlaps(a, l)).toBe(false)
  if (width <= 520) expect(l.y).toBeGreaterThanOrEqual(a.y + a.height) // stacked on a narrow screen
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  await add.click()
  await expect(page.getByRole('heading', { name: 'Add a project' })).toBeVisible()
  await expect(note(page)).toHaveCount(0) // nothing to remove
})

test('look around the sample, then remove it: the map is empty again', async ({ page }, info) => {
  await lookAround(page)
  await expect(map(page).getByRole('button', { name: /^Lena Berg, / })).toHaveCount(1)
  await expect(reminder(page)).toHaveCount(0) // made-up people need no backup
  await expect(button(page, 'Add a project')).toBeVisible()
  await expect(button(page, 'Get help with a task')).toBeVisible()
  const b = (await bar(page).boundingBox())!, { width } = page.viewportSize()!
  expect(b.x >= 0 && b.x + b.width <= width).toBe(true)
  await page.screenshot({ path: info.outputPath('sample.png') })

  await page.reload() // the sample stays open over a reload
  await expect(bar(page)).toBeVisible()
  await button(page, 'Remove sample').click()
  await expect(bar(page)).toHaveCount(0)
  await expect(hint(page)).toBeVisible()
  await expect(button(page, 'Add my first project')).toBeVisible()
  await expect(button(page, 'Look around a sample network')).toBeVisible()
  await expect(map(page).getByRole('button', { name: /^Lena Berg, / })).toHaveCount(0)
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await expect(page.getByText('0 people, 0 projects')).toBeVisible()
})

test('Load sample people in Settings also opens the sample with its bar, and the backup reminder never flashes', async ({ page }) => {
  await watch(page, 'Time for a backup')
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await button(page, 'Map').click()
  await expect(bar(page)).toBeVisible()
  await expect(reminder(page)).toHaveCount(0)
  await page.reload()
  await expect(bar(page)).toBeVisible()
  expect(await seen(page), 'the backup reminder flashes before the sample bar').toBe(false)
})

test('saving a typed project while the sample is open leaves only the real people, and then the backup reminder shows', async ({ page }) => {
  const sent: string[] = []
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost')) sent.push(r.url()) })
  await lookAround(page)
  await button(page, 'Add a project').click()
  await expect(note(page)).toBeVisible()
  await button(page, 'Fill it in myself').click()
  await expect(note(page)).toBeVisible()
  await page.getByLabel('Project name').fill('Choir trip')
  await page.getByLabel('Name', { exact: true }).fill('Lena Berg') // a sample name, but a new real person
  await button(page, 'Add a person').click()
  await page.getByLabel('Name', { exact: true }).nth(1).fill('Olga Test')
  await page.getByLabel('Skill', { exact: true }).first().fill('Singing')
  await button(page, 'Save').click()
  await expect(page.getByText('2 people added from Choir trip')).toBeVisible() // back on the map
  await expect(reminder(page)).toBeVisible({ timeout: 15_000 }) // real people need a backup, once the note has gone
  await expect(bar(page)).toHaveCount(0)
  await button(page, 'Later').click()
  await expect(page.getByText('2 people saved')).toBeVisible()
  await expect(map(page).getByRole('button', { name: /^(Lena Berg|Olga Test), / })).toHaveCount(2)
  await expect(map(page).getByRole('button', { name: /^Milo Harp, / })).toHaveCount(0)
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await expect(page.getByText('2 people, 1 project')).toBeVisible()
  expect(sent).toEqual([])
})

test('adding a person by hand while the sample is open leaves only that person', async ({ page }) => {
  await lookAround(page)
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await button(page, 'Add a person').click()
  await expect(note(page)).toBeVisible()
  await page.getByLabel('Name', { exact: true }).fill('Olga Test')
  await button(page, 'Save').click()
  await button(page, 'People').click()
  await expect(page.getByRole('button', { name: /Olga Test/ })).toHaveCount(1)
  await expect(page.getByRole('button', { name: /Lena Berg|Milo Harp/ })).toHaveCount(0)
  await button(page, 'Map').click()
  await expect(page.getByText('1 person saved')).toBeVisible()
  await expect(bar(page)).toHaveCount(0)
  await page.reload() // the new person's card is open on the map, which hides the reminder
  await expect(reminder(page)).toBeVisible()
})

test('editing a sample person keeps the sample', async ({ page }) => {
  await lookAround(page)
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await page.getByRole('button', { name: /Lena Berg/ }).first().click()
  await page.getByText(/^More about /).click(); await button(page, 'Edit').click()
  await expect(note(page)).toHaveCount(0)
  await page.getByLabel('Name', { exact: true }).fill('Lena Bergman')
  await button(page, 'Save').click()
  await expect(page.getByRole('heading', { name: 'Lena Bergman' })).toBeVisible()
  await button(page, 'People').click(); await button(page, 'Map').click()
  await expect(bar(page)).toBeVisible()
  await expect(page.getByText('60 people saved')).toBeVisible()
})

test('adding someone from a sample task: the sample and its task go, and the new person is shown instead of a missing task', async ({ page }) => {
  await lookAround(page)
  await button(page, 'Get help with a task').click()
  await page.getByLabel('What do you need help with?').fill('Tune the old zither')
  await button(page, 'List the skills myself').click()
  await page.getByLabel('Skill', { exact: true }).fill('Zither tuning')
  await button(page, 'See who can help').click()
  await page.getByRole('button', { name: 'See the full list' }).click() // the task opens on the map first
  await button(page, 'Yes, add them').click()
  await expect(note(page)).toBeVisible()
  await page.getByLabel('Name', { exact: true }).fill('Ivo Test')
  await button(page, 'Save').click()
  await expect(page.getByRole('heading', { name: 'Ivo Test' })).toBeVisible()
  await expect(page.getByText('This task is no longer in the app')).toHaveCount(0)
  await button(page, 'People').click()
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1)
})
