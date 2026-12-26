/// <reference types="node" />
import { expect, test, type Page } from '@playwright/test'
import { makeReal } from './real'
import { emptyData } from '../data/fixtures'

// Milestone 16 edge cases: a chosen person's lines and the people they know. Made-up sample people only.
test.use({ serviceWorkers: 'block' })
test.slow()

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const map = (page: Page) => page.getByRole('group', { name: 'Map of your people' })
const ball = (page: Page, name: string) => map(page).getByRole('button', { name: new RegExp(`^${name}, `) }).first()
const choose = async (page: Page, name: string) => { await ball(page, name).focus(); await page.keyboard.press('Enter'); await expect(page.locator('.sheet')).toContainText(name) }
const lit = (page: Page) => page.locator('svg.map .wire.lit')
const near = (page: Page) => page.locator('svg.map .dot3d.near')
const nearIds = (page: Page) => near(page).evaluateAll((ds) => ds.map((d) => d.getAttribute('data-id')).sort())
const middle = async (box: Promise<{ x: number; y: number; width: number; height: number } | null>) => { const b = (await box)!; return [b.x + b.width / 2, b.y + b.height / 2] as const }
async function drag(page: Page, from: readonly [number, number], to: readonly [number, number]) {
  await page.mouse.move(...from); await page.mouse.down()
  for (let i = 1; i <= 12; i++) await page.mouse.move(from[0] + (to[0] - from[0]) * i / 12, from[1] + (to[1] - from[1]) * i / 12)
  await page.mouse.up()
}
async function sample(page: Page, settings?: Record<string, unknown>) {
  await page.addInitScript((s) => {
    const w = window as unknown as { rafs: number }
    w.rafs = 0
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (f) => { w.rafs++; return raf(f) }
    if (s && !localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify(s))
  }, settings)
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await makeReal(page) // real people, so the backup reminder shows as before
  await button(page, 'Map').click(); await button(page, 'Later').click()
  await page.waitForTimeout(1500)
}
/** A spot of empty sky: no circle, nobody within a tap's reach, no button or card on top. */
const emptySpot = (page: Page) => page.evaluate(() => {
  const svg = document.querySelector('svg.map')!, dots = [...svg.querySelectorAll('.dot3d circle.ball')].map((b) => { const q = b.getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2] })
  for (let y = 70; y < innerHeight - 90; y += 10) for (let x = 6; x < innerWidth; x += 10) if (document.elementFromPoint(x, y) === svg && dots.every((d) => Math.hypot(d[0] - x, d[1] - y) > 30)) return [x, y] as const
  throw new Error('no empty sky')
})
const rafsDuring = async (page: Page, ms: number) => {
  const a = await page.evaluate(() => (window as unknown as { rafs: number }).rafs)
  await page.waitForTimeout(ms)
  return await page.evaluate(() => (window as unknown as { rafs: number }).rafs) - a
}

test('Circles view: Lena\'s gold lines to the people she knows in Harbour project show, and Harbour stands out', async ({ page }) => {
  await sample(page)
  await choose(page, 'Lena Berg') // a bridge between Old office and Harbour project, who knows people there
  const harbour = page.locator('svg.map circle.hull[data-circle="harbour project"]')
  await expect(harbour).not.toHaveClass(/faded/)
  await expect(page.locator('svg.map text.circlename[data-circle="harbour project"]')).not.toHaveClass(/faded/)
  await expect(page.locator('svg.map .wire.lit.faded')).toHaveCount(0)
  await expect(page.locator('svg.map .dot3d.near.faded')).toHaveCount(0)
  // A line to each one she knows, you included; the people of her other circle stand out too.
  expect(await near(page).count()).toBeGreaterThanOrEqual(await lit(page).count())
  expect(await page.locator('svg.map circle.hull[data-circle="harbour project"]').evaluate((h) => { const [cx, cy, r] = ['cx', 'cy', 'r'].map((a) => +h.getAttribute(a)!); return [...document.querySelectorAll('svg.map .dot3d:not(.near):not(.chosen) circle.ball')].filter((b) => { const q = b.getBoundingClientRect(); return Math.hypot(q.x + q.width / 2 - cx, q.y + q.height / 2 - cy) < r }).length })).toBe(0) // nobody in Harbour project is left out
  // In Circles the person-to-person gold lines are hidden, except the chosen person's.
  const shown = (sel: string) => page.locator(sel).evaluateAll((ls) => ls.filter((l) => getComputedStyle(l).display !== 'none').length)
  expect(await page.locator('svg.map .wire.bridge.lit').count()).toBeGreaterThan(0)
  expect(await shown('svg.map .wire.bridge.lit')).toBe(await page.locator('svg.map .wire.bridge.lit').count())
  expect(await shown('svg.map .wire.bridge:not(.lit)')).toBe(0)
  // Her line to Harbour's edge is the "linked" kind: it gives way to the person-to-person lines in the People view.
  await page.getByRole('group', { name: 'Show on the map' }).getByRole('button', { name: 'People' }).click()
  expect(await page.locator('svg.map .wire.edge.linked').count()).toBeGreaterThan(0)
  expect(await shown('svg.map .wire.edge.linked')).toBe(0)
  expect(await shown('svg.map .wire.bridge')).toBe(await page.locator('svg.map .wire.bridge').count())
})

test('switching straight from Lena to Ben leaves nothing of Lena lit', async ({ page }) => {
  await sample(page)
  await choose(page, 'Ben Okafor')
  await page.waitForTimeout(800)
  const fresh = { ids: await nearIds(page), lines: await lit(page).count() }
  await button(page, 'Close').click()
  await choose(page, 'Lena Berg')
  await page.waitForTimeout(800)
  await choose(page, 'Ben Okafor') // straight from one card to the other
  await page.waitForTimeout(800)
  expect(await nearIds(page)).toEqual(fresh.ids)
  await expect(lit(page)).toHaveCount(fresh.lines)
  await expect(page.locator('svg.map .name.near')).toHaveCount(fresh.ids.length) // labels follow the dots
  await expect(page.locator('svg.map .wire.lit.faded')).toHaveCount(0)
})

test('choosing a circle lights no person\'s lines, also right after a person', async ({ page }) => {
  await sample(page)
  await choose(page, 'Lena Berg')
  await button(page, 'Close').click()
  const choir = map(page).getByRole('button', { name: /^Choir/ }).first()
  await choir.focus(); await page.keyboard.press('Enter')
  await expect(page.locator('.sheet')).toContainText('Choir')
  await expect(lit(page)).toHaveCount(0)
  await expect(near(page)).toHaveCount(0)
  await expect(page.locator('svg.map .name.near')).toHaveCount(0)
})

test('a person with no links: only the line to you lights up; tap the empty map clears it', async ({ page }) => {
  const person = (id: number, name: string, circle: string, lastContact = '') => ({ id, name, circle, relationshipType: 'friends', contactFrequency: 'rarely', lastContact, tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private' })
  const people = [person(1, 'Ava Test', 'Alpha'), person(2, 'Ben Test', 'Alpha'), person(3, 'Gus Loner', '')]
  await page.addInitScript(() => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString() })) })
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData, people, connections: [{ id: 1, personA: 1, personB: 2 }] } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click(); await page.waitForTimeout(1500)
  await choose(page, 'Gus Loner')
  await expect(page.locator('.sheet')).toBeVisible()
  await expect(page.locator('.sheet')).not.toContainText('Knows (') // nobody to list
  await expect(lit(page)).toHaveCount(1)
  expect(await nearIds(page)).toEqual(['me'])
  await page.waitForTimeout(1000)
  expect(await lit(page).evaluateAll((ls) => ls.every((l) => +getComputedStyle(l).opacity > .4))).toBe(true) // your line shows though the map is not lit
  await page.mouse.click(...await emptySpot(page)) // empty map: tapping inside a circle would choose the circle
  await expect(page.locator('.sheet')).toHaveCount(0)
  await expect(lit(page)).toHaveCount(0)
  await expect(near(page)).toHaveCount(0)
})

test('drag and Undo while Lena is chosen: her lines are lit again, no stale marks', async ({ page }) => {
  await sample(page)
  await choose(page, 'Lena Berg')
  await page.waitForTimeout(1200)
  const before = { ids: await nearIds(page), lines: await lit(page).count() }
  // Dina is one Lena knows, so she is in view; drop her into Lena's own circle.
  await drag(page, await middle(ball(page, 'Dina Marsh').locator('circle.ball').boundingBox()), await middle(page.locator('svg.map circle.hull[data-circle="old office"]').boundingBox()))
  const note = page.getByRole('status').filter({ hasText: 'Moved Dina Marsh to Old office' })
  await expect(note).toBeVisible()
  await note.getByRole('button', { name: 'Undo' }).click()
  await expect(note).toHaveCount(0)
  await page.waitForTimeout(1500)
  if (await page.locator('.sheet').count()) { // the card stays: the map must still show her lines
    expect(await nearIds(page)).toEqual(before.ids)
    await expect(lit(page)).toHaveCount(before.lines)
  } else { // the card closed: nothing lit
    await expect(lit(page)).toHaveCount(0)
    await expect(near(page)).toHaveCount(0)
  }
  await expect(page.locator('svg.map .wire.lit.faded')).toHaveCount(0)
})

test('Simple map: lit lines and highlighted people still show', async ({ page }) => {
  await sample(page, { simpleMap: true })
  await expect(map(page)).toHaveClass(/simple/)
  await choose(page, 'Lena Berg')
  await expect(lit(page).first()).toBeVisible()
  expect(await lit(page).count()).toBeGreaterThan(1)
  expect(await near(page).count()).toBeGreaterThanOrEqual(await lit(page).count())
})

test('reduce motion: lines light at once and the map rests after choosing someone', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await sample(page)
  await choose(page, 'Lena Berg')
  await expect.poll(() => lit(page).count()).toBeGreaterThan(1)
  await page.waitForTimeout(1500)
  expect(await rafsDuring(page, 800)).toBe(0)
})

test('the map rests (no animation frames) once Lena is chosen, and after switching to Ben', async ({ page }) => {
  await sample(page)
  await choose(page, 'Lena Berg')
  await page.waitForTimeout(2000)
  expect(await rafsDuring(page, 800)).toBe(0)
  await choose(page, 'Ben Okafor')
  await page.waitForTimeout(2000)
  expect(await rafsDuring(page, 800)).toBe(0)
})

test('iPhone and iPad: highlighted names never sit on top of the card or the map buttons', async ({ page }) => {
  await sample(page)
  await choose(page, 'Lena Berg')
  await page.waitForTimeout(1500)
  const covered = await page.evaluate(() => {
    const hit = (a: DOMRect, b: DOMRect) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
    const fixed = [...document.querySelectorAll('.sheet, button')].filter((e) => !e.closest('svg.map')).map((e) => e.getBoundingClientRect()).filter((r) => r.width && r.height)
    return [...document.querySelectorAll('svg.map text.name.near:not(.gone)')].flatMap((n) => {
      const r = n.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2
      // Overlapping is fine when the card or button is on top; a name drawn over them is not.
      return fixed.some((f) => hit(r, f)) && document.elementFromPoint(x, y) === n ? [n.textContent] : []
    })
  })
  expect(covered).toEqual([])
})
