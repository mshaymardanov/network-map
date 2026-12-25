/// <reference types="node" />
import { expect, test, type Page } from '@playwright/test'
import { emptyData } from '../data/fixtures'

// Made-up people only. Milestone 15: the map rests when nothing moves, sleeps in a hidden tab, and has a simple look.
test.use({ serviceWorkers: 'block' })

const many = (n: number, circles: number) => Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `Test${i} Person${i}`, circle: `Group ${i % circles}`, relationshipType: (['work', 'family', 'friends', 'community', 'other'] as const)[i % 5], contactFrequency: 'rarely', lastContact: '', tie: i % 3 ? 'weak' : 'strong', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private' }))
const links = (n: number) => Array.from({ length: n / 2 }, (_, i) => ({ id: i + 1, personA: i + 1, personB: ((i * 7) % n) + 1 })).filter((l) => l.personA !== l.personB)

async function start(page: Page, people: unknown[], settings: Record<string, unknown> = {}) {
  await page.addInitScript((s) => localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString(), ...s })), settings)
  await page.goto('')
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData, people, connections: links(people.length) } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await page.getByRole('button', { name: 'Map', exact: true }).click()
}
/** Drags the map at the right edge, halfway down: the bottom left holds the colour key (a mouse drag works on every device size here). */
const pan = async (page: Page) => {
  const { width, height } = page.viewportSize()!
  await page.mouse.move(width - 12, height / 2); await page.mouse.down()
  for (let i = 1; i <= 8; i++) await page.mouse.move(width - 12 - i * 8, height / 2 - i * 4)
  await page.mouse.up()
}
/** A scroll and a two-finger pinch in the middle of the map, sent as the browser would (made-up fingers cannot be captured). */
const scroll = (page: Page) => page.evaluate(() => document.querySelector('svg.map')!.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, clientX: innerWidth / 2, clientY: innerHeight / 2, bubbles: true, cancelable: true })))
const pinch = (page: Page) => page.evaluate(() => {
  const svg = document.querySelector('svg.map')!, x = innerWidth / 2, y = innerHeight / 2
  svg.setPointerCapture = () => {}
  const send = (type: string, pointerId: number, dx: number) => svg.dispatchEvent(new PointerEvent(type, { pointerId, clientX: x + dx, clientY: y, bubbles: true, pointerType: 'touch' }))
  send('pointerdown', 1, -20); send('pointerdown', 2, 20)
  for (let i = 1; i <= 5; i++) { send('pointermove', 1, -20 + 2 * i); send('pointermove', 2, 20 - 2 * i) }
  send('pointerup', 1, -10); send('pointerup', 2, 10)
})
/** How many times the people on the map were moved during `ms`. */
const moves = (page: Page, ms: number, during?: () => Promise<unknown>) => Promise.all([page.evaluate((ms) => new Promise<number>((done) => {
  let n = 0
  const o = new MutationObserver((list) => { n += list.length })
  o.observe(document.querySelector('svg.map')!, { attributes: true, attributeFilter: ['transform'], subtree: true })
  setTimeout(() => { o.disconnect(); done(n) }, ms)
}), ms), during?.()]).then(([n]) => n)

/** Waits until people have settled (a slow tablet takes a few seconds), then demands a full stop: not one redraw while you only look. */
const rests = async (page: Page, ms = 1000) => {
  await expect.poll(() => moves(page, 500), { timeout: 15_000 }).toBe(0)
  expect(await moves(page, ms)).toBe(0)
}

test('300 people, everyone drawn: the map rests once settled and moves again on a pan, scroll or pinch', async ({ page }, info) => {
  test.slow()
  await start(page, many(300, 30))
  await page.waitForTimeout(3000)
  await expect(page.locator('svg.map .dot3d[role=button]:not([data-id=me])')).toHaveCount(300)
  await page.screenshot({ path: info.outputPath('300.png') })
  await rests(page, 1200) // nothing is redrawn while you only look
  expect(await moves(page, 800, () => pan(page))).toBeGreaterThan(0)
  await rests(page) // and rests again
  for (const touch of [scroll, pinch]) {
    expect(await moves(page, 800, () => touch(page))).toBeGreaterThan(0)
    await rests(page)
  }
  for (const v of ['People', 'Circles']) { // the switch wakes the map for its names, then it rests
    await page.getByRole('group', { name: 'Show on the map' }).getByRole('button', { name: v }).click()
    await rests(page)
  }
  // Frames while panning by hand: only the separate speed run on the Mac measures this.
  if (info.project.name === 'mac' && process.env.SPEED) {
    const fps = page.evaluate(() => new Promise<number>((done) => { let c = 0; const t0 = performance.now(); const f = (t: number) => { c++; t - t0 > 1500 ? done(c / 1.5) : requestAnimationFrame(f) }; requestAnimationFrame(f) }))
    const { width, height } = page.viewportSize()!
    await page.mouse.move(width - 12, height / 2); await page.mouse.down()
    for (let i = 0; i < 30; i++) { await page.mouse.move(width - 12 - i * 6, height / 2 - i * 3); await page.waitForTimeout(40) }
    await page.mouse.up()
    expect(await fps).toBeGreaterThan(25)
  }
})

test('in a hidden tab nothing is drawn; coming back draws again', async ({ page }) => {
  await start(page, many(40, 4))
  await page.waitForTimeout(2000)
  const hide = (hidden: boolean) => page.evaluate((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')) }, hidden)
  await hide(true)
  expect(await moves(page, 800, () => pan(page))).toBe(0)
  expect(await moves(page, 800, () => hide(false))).toBeGreaterThan(0)
})

test('Simple map turns off every glow; the setting is in Settings', async ({ page }) => {
  await start(page, many(12, 2), { simpleMap: true })
  await page.waitForTimeout(1200)
  const glows = () => page.evaluate(() => [...document.querySelectorAll('svg.map .glow')].filter((g) => getComputedStyle(g).display !== 'none').length)
  expect(await glows()).toBe(0)
  await page.getByRole('button', { name: 'Menu' }).click(); await page.getByRole('button', { name: 'Settings' }).click()
  const box = page.getByRole('checkbox', { name: /Simple map/ })
  await expect(box).toBeChecked()
  await box.uncheck()
  await page.getByRole('button', { name: 'Map', exact: true }).click()
  await page.waitForTimeout(800)
  expect(await glows()).toBeGreaterThan(0)
})

test('only your own glow breathes, and not at all with reduce motion', async ({ page }) => {
  await start(page, many(12, 2))
  await page.waitForTimeout(800)
  const breathing = () => page.evaluate(() => [...document.querySelectorAll('svg.map .glow')].filter((g) => getComputedStyle(g).animationName !== 'none').map((g) => g.closest('.dot3d')!.getAttribute('data-id')))
  expect(await breathing()).toEqual(['me'])
  await page.emulateMedia({ reducedMotion: 'reduce' })
  expect(await breathing()).toEqual([])
})
