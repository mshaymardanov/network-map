/// <reference types="node" />
import { expect, test, type Page } from '@playwright/test'
import { emptyData } from '../data/fixtures'

// Made-up people only.
test.use({ serviceWorkers: 'block' })
test.slow() // full maps and settling

const person = (id: number, name: string, circle: string) => ({ id, name, circle, relationshipType: 'friends', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private' })
const people = [
  person(1, 'Ava Test', 'Alpha'), person(2, 'Ben Test', 'Alpha'), person(3, 'Cy Test', 'Alpha'),
  person(4, 'Dee Test', 'Beta'), person(5, 'Eli Test', 'Beta'), person(6, 'Fay Test', 'Beta'),
  person(7, 'Gus Loner', ''),
]
const connections = [{ id: 1, personA: 3, personB: 4 }] // Cy and Dee: the only link between Alpha and Beta

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const map = (page: Page) => page.getByRole('group', { name: 'Map of your people' })
const note = (page: Page) => page.locator('.toast[role=status]')
const ball = async (page: Page, name: string) => {
  const b = (await map(page).getByRole('button', { name: new RegExp(`^${name}, `) }).first().locator('circle.ball').boundingBox())!
  return [b.x + b.width / 2, b.y + b.height / 2] as const
}
const cloud = async (page: Page, key: string) => {
  const b = (await page.locator(`svg.map circle.hull[data-circle="${key}"]`).boundingBox())!
  return [b.x + b.width / 2, b.y + b.height / 2] as const
}
async function drag(page: Page, from: readonly [number, number], to: readonly [number, number]) {
  await page.mouse.move(...from); await page.mouse.down()
  for (let i = 1; i <= 12; i++) await page.mouse.move(from[0] + (to[0] - from[0]) * i / 12, from[1] + (to[1] - from[1]) * i / 12)
  await page.mouse.up()
}
/** Same drag as touch pointer events, as an iPhone sends them. Pointer capture is stubbed because made-up pointers cannot be captured. */
async function touchDrag(page: Page, from: readonly [number, number], to: readonly [number, number], pinch = false, end = 'pointerup') {
  await page.evaluate(({ from, to, pinch, end }) => {
    const svg = document.querySelector('svg.map')!
    svg.setPointerCapture = () => {}
    const fire = (type: string, id: number, x: number, y: number) => svg.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', isPrimary: id === 1, clientX: x, clientY: y, bubbles: true }))
    fire('pointerdown', 1, ...from)
    for (let i = 1; i <= 6; i++) fire('pointermove', 1, from[0] + (to[0] - from[0]) * i / 12, from[1] + (to[1] - from[1]) * i / 12)
    if (pinch) { fire('pointerdown', 2, 30, 30); fire('pointermove', 2, 10, 10) }
    for (let i = 7; i <= 12; i++) fire('pointermove', 1, from[0] + (to[0] - from[0]) * i / 12, from[1] + (to[1] - from[1]) * i / 12)
    fire(end, 1, ...to)
    if (pinch) fire('pointerup', 2, 10, 10)
  }, { from, to, pinch, end })
}
async function start(page: Page, backedUp = true) {
  await page.addInitScript((at) => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: at })) }, backedUp ? new Date().toISOString() : '2020-01-01T00:00:00.000Z')
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData, people, connections } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click()
  await page.waitForTimeout(1800) // everyone settles
}
const circleIn = (page: Page, id: number) => page.evaluate((id) => new Promise<string | undefined>((ok) => {
  const r = indexedDB.open('network-map')
  r.onsuccess = () => { const g = r.result.transaction('people').objectStore('people').get(id); g.onsuccess = () => { ok(g.result?.circle); r.result.close() } }
}), id)

test('someone with no circle can be dropped into a circle, and Undo leaves them with no circle again', async ({ page }) => {
  await start(page)
  await drag(page, await ball(page, 'Gus Loner'), await cloud(page, 'alpha'))
  await expect(note(page)).toContainText('Moved Gus Loner to Alpha')
  expect(await circleIn(page, 7)).toBe('Alpha')
  await note(page).getByRole('button', { name: 'Undo' }).click()
  await expect(note(page)).toHaveCount(0)
  expect(await circleIn(page, 7)).toBe('')
})

test('a bridge can be moved into the circle they link to', async ({ page }) => {
  await start(page)
  await drag(page, await ball(page, 'Cy Test'), await cloud(page, 'beta'))
  await expect(note(page)).toContainText('Moved Cy Test to Beta')
  expect(await circleIn(page, 3)).toBe('Beta')
})

test('letting go inside your own circle or on You changes nothing', async ({ page }) => {
  await start(page)
  await drag(page, await ball(page, 'Ava Test'), await cloud(page, 'alpha'))
  const me = (await page.locator('svg.map [data-id="me"] > circle.ball').boundingBox())!
  await drag(page, await ball(page, 'Ava Test'), [me.x + me.width / 2, me.y + me.height / 2])
  await page.waitForTimeout(400)
  await expect(note(page)).toHaveCount(0)
  expect(await circleIn(page, 1)).toBe('Alpha')
})

test('dropping with the legend open closes it and shows the note', async ({ page }) => {
  await start(page)
  if (!await button(page, 'What you see').isVisible()) await button(page, 'Menu').click() // a narrow screen keeps it in the menu
  await button(page, 'What you see').click()
  await expect(page.getByRole('region', { name: 'What you see' })).toBeVisible()
  await page.waitForTimeout(1500) // the map moves out from under the card
  await drag(page, await ball(page, 'Ava Test'), await cloud(page, 'beta'))
  await expect(note(page)).toBeVisible()
  await expect(page.getByRole('region', { name: 'What you see' })).toHaveCount(0)
})

test('the target lights up while dragging and goes dark after', async ({ page }) => {
  await start(page)
  const from = await ball(page, 'Ava Test'), to = await cloud(page, 'beta')
  await page.mouse.move(...from); await page.mouse.down()
  for (let i = 1; i <= 12; i++) await page.mouse.move(from[0] + (to[0] - from[0]) * i / 12, from[1] + (to[1] - from[1]) * i / 12)
  await expect(page.locator('svg.map circle.hull.drop[data-circle="beta"]')).toHaveCount(1)
  await page.mouse.move(20, 400)
  await expect(page.locator('svg.map .drop')).toHaveCount(0)
  await page.mouse.up()
  await expect(note(page)).toHaveCount(0)
})

test('touch drag moves a person; a second finger (pinch) while dragging cancels the move', async ({ page }) => {
  await start(page)
  await touchDrag(page, await ball(page, 'Ava Test'), await cloud(page, 'beta'), true)
  await page.waitForTimeout(400)
  await expect(note(page)).toHaveCount(0)
  expect(await circleIn(page, 1)).toBe('Alpha')
  await page.waitForTimeout(1500)
  await touchDrag(page, await ball(page, 'Ava Test'), await cloud(page, 'beta'))
  await expect(note(page)).toContainText('Moved Ava Test to Beta')
  expect(await circleIn(page, 1)).toBe('Beta')
})

test('a finger drag that Safari ends as cancelled still drops into the lit circle', async ({ page }) => {
  await start(page)
  await touchDrag(page, await ball(page, 'Ava Test'), await cloud(page, 'beta'), false, 'pointercancel')
  await expect(note(page)).toContainText('Moved Ava Test to Beta')
  expect(await circleIn(page, 1)).toBe('Beta')
})

test('Undo after the person was deleted in another tab says it did not work and does not crash', async ({ page, context }) => {
  await start(page)
  await drag(page, await ball(page, 'Ava Test'), await cloud(page, 'beta'))
  await expect(note(page)).toBeVisible()
  const other = await context.newPage()
  await other.goto('')
  await other.evaluate(() => new Promise<void>((ok) => { const r = indexedDB.open('network-map'); r.onsuccess = () => { const tx = r.result.transaction('people', 'readwrite'); tx.objectStore('people').delete(1); tx.oncomplete = () => { r.result.close(); ok() } } }))
  await other.close()
  const said = page.waitForEvent('dialog').then(async (d) => { const m = d.message(); await d.dismiss(); return m })
  await note(page).getByRole('button', { name: 'Undo' }).click()
  expect(await said).toBe('That did not work. Nothing was changed.')
  expect(await circleIn(page, 1)).toBeUndefined() // not brought back by the Undo
  await expect(map(page)).toBeVisible()
})

test('a failed save shows the message, no note, and the person stays in their circle', async ({ page }) => {
  await start(page)
  await page.evaluate(() => {
    const fail = () => { throw new DOMException('full', 'QuotaExceededError') }
    IDBObjectStore.prototype.put = fail; IDBCursor.prototype.update = fail
  })
  const said = page.waitForEvent('dialog').then(async (d) => { const m = d.message(); await d.dismiss(); return m })
  await drag(page, await ball(page, 'Ava Test'), await cloud(page, 'beta'))
  expect(await said).toBe('That did not work. Nothing was changed.')
  await expect(note(page)).toHaveCount(0)
  expect(await circleIn(page, 1)).toBe('Alpha')
})

test('the note, with Undo, can be pressed when the backup reminder is showing', async ({ page }) => {
  await start(page, false)
  await expect(page.getByRole('region', { name: /back/i }).first()).toBeVisible() // the backup reminder
  await drag(page, await ball(page, 'Ava Test'), await cloud(page, 'beta'))
  await expect(note(page)).toBeVisible()
  await note(page).getByRole('button', { name: 'Undo' }).click({ timeout: 3000 }) // fails if a card covers it
  await expect(note(page)).toHaveCount(0)
  expect(await circleIn(page, 1)).toBe('Alpha')
})

test('the note fits 320 px with a long name and a long circle name, and is readable in dark mode', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 })
  await page.emulateMedia({ colorScheme: 'dark' })
  people[0].name = 'Bartholomew-Maximilian Testington-Smythe'
  people[3].circle = people[4].circle = people[5].circle = 'Neighbourhood allotment garden committee'
  try { await start(page) } finally { people[0].name = 'Ava Test'; people[3].circle = people[4].circle = people[5].circle = 'Beta' }
  await drag(page, await ball(page, 'Bartholomew-Maximilian Testington-Smythe'), await cloud(page, 'neighbourhood allotment garden committee'))
  await expect(note(page)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const undo = note(page).getByRole('button', { name: 'Undo' })
  const b = (await undo.boundingBox())!
  expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(320); expect(b.height).toBeGreaterThanOrEqual(44)
  const look = await note(page).evaluate((el) => { const s = getComputedStyle(el), u = getComputedStyle(el.querySelector('button')!); return [s.color, s.backgroundColor, u.color] })
  expect(look[0]).not.toBe(look[1]); expect(look[2]).not.toBe(look[1])
  expect(await page.evaluate(() => document.documentElement.dataset.mode)).toBe('dark')
})

test('keyboard: the note is a status and Undo can be reached with Tab', async ({ page }) => {
  await start(page)
  await drag(page, await ball(page, 'Ava Test'), await cloud(page, 'beta'))
  await expect(page.getByRole('status').filter({ hasText: 'Moved Ava Test to Beta' })).toBeVisible()
  let reached = false
  for (let i = 0; i < 40 && !reached; i++) { await page.keyboard.press('Tab'); reached = await page.evaluate(() => document.activeElement?.closest('.toast') !== null) }
  expect(reached).toBe(true)
  await page.keyboard.press('Enter')
  await expect(note(page)).toHaveCount(0)
  expect(await circleIn(page, 1)).toBe('Alpha')
})
