import { expect, test, type Page } from '@playwright/test'
import { makeReal } from './real'

// Milestone 15: the map loop sleeps when nothing moves. These check that it still wakes for everything that should change the map.
// Made-up sample people only.
test.use({ serviceWorkers: 'block' })
test.slow()

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const map = (page: Page) => page.getByRole('group', { name: 'Map of your people' })
const ball = (page: Page, name: string) => map(page).getByRole('button', { name: new RegExp(`^${name}, `) }).first()
const middle = async (box: Promise<{ x: number; y: number; width: number; height: number } | null>) => { const b = (await box)!; return [b.x + b.width / 2, b.y + b.height / 2] as const }
async function drag(page: Page, from: readonly [number, number], to: readonly [number, number]) {
  await page.mouse.move(...from); await page.mouse.down()
  for (let i = 1; i <= 12; i++) await page.mouse.move(from[0] + (to[0] - from[0]) * i / 12, from[1] + (to[1] - from[1]) * i / 12)
  await page.mouse.up()
}
async function sample(page: Page) {
  // Counts animation frames asked for, and pointer listeners on the map (added minus removed).
  await page.addInitScript(() => {
    const w = window as unknown as { rafs: number; downs: number }
    w.rafs = 0; w.downs = 0
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (f) => { w.rafs++; return raf(f) }
    const add = EventTarget.prototype.addEventListener
    EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: unknown[]) {
      if (type === 'pointerdown' && this instanceof SVGSVGElement && this.classList.contains('map')) w.downs++
      return (add as (...a: unknown[]) => void).call(this, type, ...rest)
    } as typeof add
    const remove = EventTarget.prototype.removeEventListener
    EventTarget.prototype.removeEventListener = function (this: EventTarget, type: string, ...rest: unknown[]) {
      if (type === 'pointerdown' && this instanceof SVGSVGElement && this.classList.contains('map')) w.downs--
      return (remove as (...a: unknown[]) => void).call(this, type, ...rest)
    } as typeof remove
  })
  await page.addInitScript(() => localStorage.setItem('network-map-settings', JSON.stringify({ ...JSON.parse(localStorage.getItem('network-map-settings') ?? '{}'), insightsOff: true }))) // these tests are about the map; the line would move it down
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await makeReal(page) // real people, so the backup reminder shows as before
  await button(page, 'Map').click(); await button(page, 'Later').click()
  await page.waitForTimeout(1800)
}
const rafsDuring = async (page: Page, ms: number) => {
  const a = await page.evaluate(() => (window as unknown as { rafs: number }).rafs)
  await page.waitForTimeout(ms)
  return await page.evaluate(() => (window as unknown as { rafs: number }).rafs) - a
}
const where = (page: Page, name: string) => ball(page, name).getAttribute('transform')

test('the map rests, then wakes for the switch, a tap on a person, closing the card and a resize', async ({ page }) => {
  await sample(page)
  expect(await rafsDuring(page, 1000)).toBe(0) // resting: no frames at all
  const n = await page.locator('svg.map .dot3d').count(), shown = () => page.locator('svg.map text.name:not(.gone)').count(), few = await shown()
  const switched = rafsDuring(page, 600)
  await page.getByRole('group', { name: 'Show on the map' }).getByRole('button', { name: 'People' }).click()
  expect(await switched).toBeGreaterThan(0) // woke to place the names
  await page.waitForTimeout(1800)
  expect(await shown()).toBeGreaterThan(few)
  expect(await page.locator('svg.map .dot3d').count()).toBe(n) // nobody added or removed
  expect(await rafsDuring(page, 800)).toBe(0)
  await page.getByRole('group', { name: 'Show on the map' }).getByRole('button', { name: 'Circles' }).click()
  await page.waitForTimeout(1800)

  const before = await where(page, 'Milo Harp')
  await ball(page, 'Milo Harp').focus(); await page.keyboard.press('Enter')
  await expect(page.locator('.sheet')).toBeVisible()
  await expect.poll(() => page.locator('svg.map .dot3d.faded').count()).toBeGreaterThan(0)
  await page.waitForTimeout(1200)
  expect(await where(page, 'Milo Harp')).not.toBe(before) // the view glided to them
  expect(await rafsDuring(page, 800)).toBe(0)

  const chosen = await where(page, 'Milo Harp')
  await button(page, 'Close').click()
  await page.waitForTimeout(1200)
  await expect(page.locator('svg.map .dot3d.faded')).toHaveCount(0)
  expect(await where(page, 'Milo Harp')).not.toBe(chosen)

  const size = page.viewportSize()!
  const wide = await where(page, 'Milo Harp')
  await page.setViewportSize({ width: size.height, height: size.width }) // turn the device
  await page.waitForTimeout(1500)
  expect(await where(page, 'Milo Harp')).not.toBe(wide)
  expect(await rafsDuring(page, 800)).toBe(0)
})

test('a name shows on focus even when the map is asleep; tapping you lights your lines', async ({ page }) => {
  await sample(page)
  // Pick someone whose name is hidden at rest. Each dot's name is drawn in the same order as the dots.
  const i = await page.locator('svg.map text.name').evaluateAll((ts) => ts.findIndex((t) => t.classList.contains('gone')))
  expect(i).toBeGreaterThan(0)
  await page.locator('svg.map g.dot3d').nth(i).focus()
  await expect(page.locator('svg.map text.name').nth(i)).not.toHaveClass(/gone/)
  await map(page).locator('[data-id=me]').focus(); await page.keyboard.press('Enter')
  await expect(map(page)).toHaveClass(/lit/)
  await expect(map(page)).not.toHaveClass(/lit/, { timeout: 5000 })
})

test('with reduce motion a tap on a person still changes the map', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await sample(page)
  const before = await where(page, 'Milo Harp')
  await ball(page, 'Milo Harp').focus(); await page.keyboard.press('Enter')
  await expect.poll(() => where(page, 'Milo Harp')).not.toBe(before)
  await expect(page.getByRole('region', { name: 'Milo Harp' })).toBeVisible() // the panel comes once his details are read
  expect(await rafsDuring(page, 600)).toBe(0)
})

test('leaving the map leaves no loop running; coming back draws it', async ({ page }) => {
  await sample(page)
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await page.waitForTimeout(500)
  expect(await rafsDuring(page, 1000)).toBe(0)
  await button(page, 'Map').click()
  await expect(map(page).locator('[data-id=me]')).toHaveAttribute('transform', /translate\((?!0,0)/)
})

test('after a move and Undo the map has one set of pointer listeners, not one per redraw', async ({ page }) => {
  await sample(page)
  const downs = await page.evaluate(() => (window as unknown as { downs: number }).downs)
  await drag(page, await middle(ball(page, 'Milo Harp').locator('circle.ball').boundingBox()), await middle(page.locator('svg.map circle.hull[data-circle="family"]').boundingBox()))
  const note = page.getByRole('status').filter({ hasText: 'Moved Milo Harp to Family' })
  await expect(note).toBeVisible()
  await note.getByRole('button', { name: 'Undo' }).click()
  await expect(note).toHaveCount(0)
  // Each redraw adds a drawMap; the old ones' listeners must go with stop(), or old maps still answer taps and drops.
  expect(await page.evaluate(() => (window as unknown as { downs: number }).downs)).toBe(downs)
})

/** Everyone's circle, read straight from the device's database. */
const allCircles = (page: Page) => page.evaluate(() => new Promise<string[]>((ok) => {
  const r = indexedDB.open('network-map')
  r.onsuccess = () => {
    const db = r.result, store = [...db.objectStoreNames].find((n) => /people/i.test(n))!
    const all = db.transaction(store).objectStore(store).getAll()
    all.onsuccess = () => { ok(all.result.map((p: { name: string; circle: string }) => `${p.name}: ${p.circle}`).sort()); db.close() }
  }
}))

test('move a person and Undo, three times: nobody else changes circle', async ({ page }) => {
  await sample(page)
  const before = await allCircles(page)
  for (let i = 0; i < 3; i++) {
    await drag(page, await middle(ball(page, 'Milo Harp').locator('circle.ball').boundingBox()), await middle(page.locator('svg.map circle.hull[data-circle="family"]').boundingBox()))
    const note = page.getByRole('status').filter({ hasText: 'Moved Milo Harp to Family' })
    await expect(note).toBeVisible()
    await note.getByRole('button', { name: 'Undo' }).click()
    await expect(note).toHaveCount(0)
    await page.waitForTimeout(1800)
  }
  expect(await allCircles(page)).toEqual(before)
})
