/// <reference types="node" />
import { expect, test, type Page } from '@playwright/test'
import { emptyData } from '../data/fixtures'

// Made-up people only.
test.use({ serviceWorkers: 'block' })

const many = (n: number, circles: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `Test${i} Person${i}`, circle: `Group ${i % circles}`, relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private' }))
const map = (page: Page) => page.getByRole('group', { name: 'Map of your people' })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const person = (page: Page, i: number) => map(page).getByRole('button', { name: new RegExp(`^Test${i} Person${i}, `) })
const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true })

async function start(page: Page, n = 60, circles = 6, backedUp = true) {
  await page.addInitScript((at) => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: at })) }, backedUp ? new Date().toISOString() : '2020-01-01T00:00:00.000Z')
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData, people: many(n, circles) } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click()
  await page.waitForTimeout(1300)
}
/** Opens a closed circle with the keyboard, then closes its card. */
async function openCircle(page: Page, g: number) {
  await map(page).getByRole('button', { name: new RegExp(`^Group ${g}, circle`) }).first().focus()
  await page.keyboard.press('Enter')
  await card(page, `Group ${g}`).getByRole('button', { name: 'Close', exact: true }).click()
}
const balls = (page: Page) => page.evaluate(() => [...document.querySelectorAll('svg.map .dot3d[role=button]:not([data-id=me])')].map((g) => {
  const r = g.querySelector(':scope > circle:last-of-type')!.getBoundingClientRect()
  return { name: g.getAttribute('aria-label')!, x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width / 2 }
}))
const box = async (page: Page, name: string) => (await button(page, name).boundingBox())!

test('renaming an open circle keeps it and the other open circles open', async ({ page }) => {
  await start(page)
  await openCircle(page, 0); await openCircle(page, 1)
  await expect(person(page, 0)).toBeVisible(); await expect(person(page, 1)).toBeVisible()
  await map(page).getByRole('button', { name: /^Group 1, circle/ }).focus(); await page.keyboard.press('Enter')
  page.once('dialog', (d) => d.accept('Renamed Test'))
  await card(page, 'Group 1').getByRole('button', { name: 'Rename circle' }).click()
  await expect(card(page, 'Renamed Test')).toBeVisible()
  await expect(person(page, 1)).toBeVisible() // the renamed circle
  await expect(person(page, 0)).toBeVisible() // the other circle the user opened
})

test('changing a relationship keeps the other open circles open', async ({ page }) => {
  await start(page)
  await openCircle(page, 0); await openCircle(page, 1)
  await person(page, 1).focus(); await page.keyboard.press('Enter')
  await card(page, 'Test1 Person1').getByLabel('Relationship').selectOption('family')
  await expect(person(page, 1)).toHaveAccessibleName(/Family$/)
  await expect(person(page, 0)).toBeVisible()
})

test('Open all, then a reload of the data (relationship change) keeps everyone open', async ({ page }) => {
  await start(page)
  await button(page, 'Open all').click()
  await expect(map(page).getByRole('button', { name: /^Test\d+ Person/ })).toHaveCount(60)
  await person(page, 2).focus(); await page.keyboard.press('Enter')
  await card(page, 'Test2 Person2').getByLabel('Relationship').selectOption('friends')
  await expect(person(page, 2)).toHaveAccessibleName(/Friends$/)
  await expect(map(page).getByRole('button', { name: /^Test\d+ Person/ })).toHaveCount(60)
})

test('Close all while a person card is open does not hide that person inside a closed ball', async ({ page }) => {
  await start(page)
  await openCircle(page, 0)
  await person(page, 0).focus(); await page.keyboard.press('Enter')
  await expect(card(page, 'Test0 Person0')).toBeVisible()
  await button(page, 'Close all').click()
  // Either the card closes, or the person stays drawn on the map.
  if (await card(page, 'Test0 Person0').count()) await expect(person(page, 0)).toBeVisible()
})

test('keyboard: Open all, Close all and Close circle leave focus on something useful', async ({ page }) => {
  await start(page)
  await button(page, 'Open all').focus(); await page.keyboard.press('Enter')
  await expect(person(page, 0)).toBeVisible()
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY')
  await button(page, 'Close all').focus(); await page.keyboard.press('Enter')
  await expect(person(page, 0)).toHaveCount(0)
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY')
})

test('screen reader: Open all and Close all are named buttons reachable with Tab', async ({ page }) => {
  await start(page)
  await expect(button(page, 'Open all')).toHaveAttribute('type', 'button')
  const seen: string[] = []
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); seen.push(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '')) }
  expect(seen).toContain('Open all')
})

test('200 people in 25 circles, Open all: everyone on screen, smooth, buttons clear of people', async ({ page }, info) => {
  await start(page, 200, 25)
  await button(page, 'Open all').click()
  await page.waitForTimeout(1800)
  await page.screenshot({ path: info.outputPath('all-200.png') })
  const all = await balls(page), { width, height } = page.viewportSize()!
  expect(all).toHaveLength(200)
  expect(all.filter((b) => b.x - b.r < 0 || b.x + b.r > width || b.y - b.r < 0 || b.y + b.r > height).map((b) => b.name)).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const b = await box(page, 'Close all')
  expect(all.filter((d) => d.y - d.r < b.y + b.height && d.x + d.r > b.x && d.x - d.r < b.x + b.width).map((d) => d.name)).toEqual([])
  const fps = await page.evaluate(() => new Promise<number>((done) => { let c = 0; const t0 = performance.now(); const f = (t: number) => { c++; t - t0 > 1500 ? done(c / 1.5) : requestAnimationFrame(f) }; requestAnimationFrame(f) }))
  // Speed is only measured in the separate run (`SPEED=1`, one test at a time): other tests running at once slow it down.
  // The test version of Safari draws without the graphics chip, so only the Mac number means anything.
  if (info.project.name === 'mac' && process.env.SPEED) expect(fps).toBeGreaterThan(25)
  const shown = await page.locator('svg.map text.circlename:not(.gone)').count()
  expect(shown).toBe(25) // every circle keeps its name
})

test('320 px wide: both buttons fit next to Legend and Menu without covering them', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await start(page)
  await openCircle(page, 0)
  await page.waitForTimeout(1500) // people settle
  await page.screenshot({ path: info.outputPath('320.png') })
  const open = await box(page, 'Open all'), close = await box(page, 'Close all'), legend = await box(page, 'What you see'), menu = await box(page, 'Menu')
  const hit = (a: typeof open, b: typeof open) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
  for (const b of [open, close]) { expect(hit(b, legend)).toBe(false); expect(hit(b, menu)).toBe(false); expect(b.x >= 0 && b.x + b.width <= 320).toBe(true); expect(b.height).toBeGreaterThanOrEqual(44) }
  const all = await balls(page)
  const low = Math.max(open.y + open.height, close.y + close.height)
  expect(all.filter((d) => d.y - d.r < low && [open, close].some((b) => d.x + d.r > b.x && d.x - d.r < b.x + b.width)).map((d) => d.name)).toEqual([])
})

test('the legend and the menu hide the buttons and keep the open circles', async ({ page }) => {
  await start(page)
  await openCircle(page, 0)
  await button(page, 'What you see').click()
  await expect(button(page, 'Close all')).toHaveCount(0)
  await button(page, 'What you see').click()
  await expect(button(page, 'Close all')).toBeVisible()
  await expect(person(page, 0)).toBeVisible()
  await button(page, 'Menu').click()
  await expect(button(page, 'Open all')).toHaveCount(0)
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('button', { name: 'Close', exact: true }).click()
  await expect(person(page, 0)).toBeVisible()
})

test('backup reminder at the same time: Open all works and nobody hides behind the card', async ({ page }, info) => {
  await start(page, 60, 6, false)
  await expect(page.getByRole('region', { name: /back/i })).toBeVisible()
  await button(page, 'Open all').click()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: info.outputPath('reminder.png') })
  const sheet = (await page.locator('section.sheet').boundingBox())!, all = await balls(page)
  expect(all).toHaveLength(60)
  expect(all.filter((d) => d.y + d.r > sheet.y && d.x + d.r > sheet.x && d.x - d.r < sheet.x + sheet.width).map((d) => d.name)).toEqual([])
})

test('dark mode: the buttons are readable', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await start(page)
  await page.getByRole('button', { name: 'Menu' }) // map is up
  const [fg, bg] = await button(page, 'Open all').evaluate((e) => { const s = getComputedStyle(e); return [s.color, s.backgroundColor] })
  expect(fg).not.toBe(bg)
  const lum = (c: string) => { const [r, g, b] = c.match(/[\d.]+/g)!.map(Number); return (0.299 * r + 0.587 * g + 0.114 * b) / 255 }
  expect(lum(fg)).toBeGreaterThan(.6) // light text on the dark map
})
