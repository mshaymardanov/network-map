/// <reference types="node" />
import { expect, test, type Page } from '@playwright/test'
import { emptyData } from '../data/fixtures'

// Made-up people only.
test.use({ serviceWorkers: 'block' })

const many = (n: number, circles: number, more: (i: number) => object = () => ({})) => Array.from({ length: n }, (_, i) => ({ id: i + 1, name: `Test${i} Person${i}`, circle: `Group ${i % circles}`, relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more(i) }))
const map = (page: Page) => page.getByRole('group', { name: 'Map of your people' })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const person = (page: Page, i: number) => map(page).getByRole('button', { name: new RegExp(`^Test${i} Person${i}, `) })
const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true })

async function start(page: Page, n = 60, circles = 6, backedUp = true, more?: (i: number) => object, links: number[][] = []) {
  await page.addInitScript((at) => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: at, insightsOff: true })) }, backedUp ? new Date().toISOString() : '2020-01-01T00:00:00.000Z')
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData, people: many(n, circles, more), connections: links.map(([personA, personB], i) => ({ id: i + 1, personA, personB })) } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click()
  await page.waitForTimeout(1300)
}
const views = (page: Page) => page.getByRole('group', { name: 'Show on the map' })
const view = (page: Page, name: 'Circles' | 'People') => views(page).getByRole('button', { name, exact: true })
/** Opens a circle's card with the keyboard, then closes it. */
async function openCircle(page: Page, g: number) {
  await map(page).getByRole('button', { name: new RegExp(`^Group ${g}, circle`) }).first().focus()
  await page.keyboard.press('Enter')
  await card(page, `Group ${g}`).getByRole('button', { name: 'Close', exact: true }).click()
}
const balls = (page: Page) => page.evaluate(() => [...document.querySelectorAll('svg.map .dot3d[role=button]:not([data-id=me])')].map((g) => {
  const r = g.querySelector(':scope > circle.ball')!.getBoundingClientRect()
  return { name: g.getAttribute('aria-label')!, x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width / 2 }
}))
const box = async (page: Page, name: string) => (await button(page, name).boundingBox())!
/** The switch, Menu and the counts at the top: nobody may sit under them at first. */
const topBar = (page: Page) => page.evaluate(() => [...document.querySelectorAll('.home .switch button, .home > button.corner, .home .panel')].map((e) => e.getBoundingClientRect()).filter((r) => r.width).map((r) => ({ x: r.x, y: r.y, width: r.width, height: r.height })))
const under = (all: Awaited<ReturnType<typeof balls>>, bars: { x: number; y: number; width: number; height: number }[]) => all.filter((d) => bars.some((b) => d.y - d.r < b.y + b.height && d.y + d.r > b.y && d.x + d.r > b.x && d.x - d.r < b.x + b.width)).map((d) => d.name)
/** Opens "What you see": in the colour key on a wide screen, in the menu on a narrow one. */
const openLegend = async (page: Page) => {
  if (!await button(page, 'What you see').isVisible()) await button(page, 'Menu').click()
  await button(page, 'What you see').click()
}

test('renaming a circle keeps everyone on the map and the card follows the new name', async ({ page }) => {
  await start(page)
  await openCircle(page, 0)
  await map(page).getByRole('button', { name: /^Group 1, circle/ }).focus(); await page.keyboard.press('Enter')
  page.once('dialog', (d) => d.accept('Renamed Test'))
  await card(page, 'Group 1').getByRole('button', { name: 'Rename circle' }).click()
  await expect(card(page, 'Renamed Test')).toBeVisible()
  await expect(map(page).getByRole('button', { name: /^Renamed Test, circle of 10 people/ })).toHaveCount(1)
  await expect(map(page).getByRole('button', { name: /^Test\d+ Person/ })).toHaveCount(60)
  await expect(person(page, 1)).toBeVisible(); await expect(person(page, 0)).toBeVisible()
})

test('changing a relationship keeps everyone on the map', async ({ page }) => {
  await start(page)
  await person(page, 1).focus(); await page.keyboard.press('Enter')
  await card(page, 'Test1 Person1').getByText('More about Test1').click() // the Relationship choice is under it
  await card(page, 'Test1 Person1').getByLabel('Relationship').selectOption('family')
  await expect(person(page, 1)).toHaveAccessibleName(/Family$/)
  await expect(map(page).getByRole('button', { name: /^Test\d+ Person/ })).toHaveCount(60)
})

test('the People view stays after a reload of the data (relationship change)', async ({ page }) => {
  await start(page)
  await view(page, 'People').click()
  await expect(map(page)).toHaveClass(/people/)
  await person(page, 2).focus(); await page.keyboard.press('Enter')
  await card(page, 'Test2 Person2').getByText('More about Test2').click() // the Relationship choice is under it
  await card(page, 'Test2 Person2').getByLabel('Relationship').selectOption('friends')
  await expect(person(page, 2)).toHaveAccessibleName(/Friends$/)
  await expect(map(page)).toHaveClass(/people/) // the map was drawn again
  await expect(view(page, 'People')).toHaveAttribute('aria-pressed', 'true')
  await expect(map(page).getByRole('button', { name: /^Test\d+ Person/ })).toHaveCount(60)
})

test('switching views while a person card is open keeps that person chosen and in sight', async ({ page }) => {
  await start(page)
  await person(page, 0).focus(); await page.keyboard.press('Enter')
  await expect(card(page, 'Test0 Person0')).toBeVisible()
  for (const v of ['People', 'Circles'] as const) {
    await view(page, v).click()
    await expect(view(page, v)).toHaveAttribute('aria-pressed', 'true')
    await expect(card(page, 'Test0 Person0')).toBeVisible()
    await expect(person(page, 0)).toHaveClass(/chosen/)
    await expect(person(page, 0)).not.toHaveClass(/faded/)
    await expect(page.locator('svg.map text.name:not(.gone)').filter({ hasText: 'Test0 Person0' })).toHaveCount(1) // the chosen one is always named
  }
})

test('keyboard: the switch buttons work with Enter and Space and keep the focus', async ({ page }) => {
  await start(page)
  await view(page, 'People').focus(); await page.keyboard.press('Enter')
  await expect(view(page, 'People')).toHaveAttribute('aria-pressed', 'true')
  await expect(view(page, 'Circles')).toHaveAttribute('aria-pressed', 'false')
  await expect(view(page, 'People')).toBeFocused()
  await view(page, 'Circles').focus(); await page.keyboard.press(' ')
  await expect(view(page, 'Circles')).toHaveAttribute('aria-pressed', 'true')
  await expect(view(page, 'Circles')).toBeFocused()
  await expect(map(page).getByRole('button', { name: /^Test\d+ Person/ })).toHaveCount(60)
})

test('screen reader: the switch is a named group of two buttons reachable with Tab', async ({ page }) => {
  await start(page)
  await expect(views(page)).toHaveCount(1)
  for (const v of ['Circles', 'People'] as const) await expect(view(page, v)).toHaveAttribute('type', 'button')
  const seen: string[] = []
  for (let i = 0; i < 12; i++) { await page.keyboard.press('Tab'); seen.push(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent || '')) }
  expect(seen).toContain('Circles')
  expect(seen).toContain('People')
})

test('200 people in 25 circles: everyone drawn and apart, smooth, nobody under the top bar at first', async ({ page }, info) => {
  await start(page, 200, 25)
  await page.waitForTimeout(1800)
  await page.screenshot({ path: info.outputPath('all-200.png') })
  const all = await balls(page), { width, height } = page.viewportSize()!
  expect(all).toHaveLength(200)
  // A laptop shows everyone; a phone or tablet pans instead of shrinking past half size, starting at the top.
  if (info.project.name === 'mac') expect(all.filter((b) => b.x - b.r < 0 || b.x + b.r > width || b.y - b.r < 0 || b.y + b.r > height).map((b) => b.name)).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(under(all, await topBar(page))).toEqual([])
  expect(all.flatMap((a, i) => all.slice(i + 1).filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < (a.r + b.r) * .8).map((b) => `${a.name} / ${b.name}`))).toEqual([])
  const fps = await page.evaluate(() => new Promise<number>((done) => { let c = 0; const t0 = performance.now(); const f = (t: number) => { c++; t - t0 > 1500 ? done(c / 1.5) : requestAnimationFrame(f) }; requestAnimationFrame(f) }))
  // Speed is only measured in the separate run (`SPEED=1`, one test at a time): other tests running at once slow it down.
  // The test version of Safari draws without the graphics chip, so only the Mac number means anything.
  if (info.project.name === 'mac' && process.env.SPEED) expect(fps).toBeGreaterThan(25)
  await expect(page.locator('svg.map text.circlename:not(.gone)')).toHaveCount(25) // every circle keeps its name
})

test('320 px wide: the switch fits next to Menu, the counts sit under it, nobody under them at first', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await start(page)
  await page.waitForTimeout(1500) // people settle
  await page.screenshot({ path: info.outputPath('320.png') })
  const circles = (await view(page, 'Circles').boundingBox())!, people = (await view(page, 'People').boundingBox())!, menu = await box(page, 'Menu')
  const panel = (await page.locator('.home .panel').boundingBox())!
  const hit = (a: typeof menu, b: typeof menu) => a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
  for (const b of [circles, people]) { expect(hit(b, menu)).toBe(false); expect(hit(b, panel)).toBe(false); expect(b.x >= 0 && b.x + b.width <= 320).toBe(true); expect(b.height).toBeGreaterThanOrEqual(44) }
  expect(hit(panel, menu)).toBe(false)
  expect(panel.x >= 0 && panel.x + panel.width <= 320).toBe(true)
  expect(under(await balls(page), await topBar(page))).toEqual([])
})

test('"What you see" and the menu hide the switch; closing them brings it back and nobody goes missing', async ({ page }) => {
  await start(page)
  await openLegend(page)
  await expect(card(page, 'What you see')).toBeVisible()
  await expect(views(page)).toHaveCount(0)
  await card(page, 'What you see').getByRole('button', { name: 'Close', exact: true }).click()
  await expect(view(page, 'Circles')).toBeVisible()
  await button(page, 'Menu').click()
  await expect(views(page)).toHaveCount(0)
  await page.getByRole('navigation', { name: 'Menu' }).getByRole('button', { name: 'Close', exact: true }).click()
  await expect(view(page, 'People')).toBeVisible()
  await expect(map(page).getByRole('button', { name: /^Test\d+ Person/ })).toHaveCount(60)
})

test('backup reminder at the same time: nobody hides behind the card, in Circles and back from People', async ({ page }, info) => {
  await start(page, 60, 6, false)
  await expect(page.getByRole('region', { name: /back/i })).toBeVisible()
  const behind = async () => {
    const sheet = (await page.locator('section.sheet').boundingBox())!, all = await balls(page)
    expect(all).toHaveLength(60)
    return all.filter((d) => d.y + d.r > sheet.y && d.y - d.r < sheet.y + sheet.height && d.x + d.r > sheet.x && d.x - d.r < sheet.x + sheet.width).map((d) => d.name)
  }
  await page.waitForTimeout(1500)
  expect(await behind()).toEqual([])
  await view(page, 'People').click()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: info.outputPath('reminder.png') })
  const { width, height } = page.viewportSize()!
  if (width >= height * .9) expect(await behind()).toEqual([]) // a narrow screen zooms in for the names, so some people go past every edge
  await view(page, 'Circles').click() // back to the whole map
  await page.waitForTimeout(1500)
  expect(await behind()).toEqual([])
})

test('dark mode (the default): the switch is readable', async ({ page }) => {
  await start(page)
  expect(await page.evaluate(() => document.documentElement.dataset.mode)).toBe('dark')
  const lum = (c: string) => { const [r, g, b] = c.match(/[\d.]+/g)!.map(Number); return (0.299 * r + 0.587 * g + 0.114 * b) / 255 }
  for (const v of ['Circles', 'People'] as const) {
    const [fg, bg] = await view(page, v).evaluate((e) => { const s = getComputedStyle(e); return [s.color, s.backgroundColor] })
    expect(fg).not.toBe(bg)
    expect(lum(fg)).toBeGreaterThan(.6) // light text on the dark map
  }
})

/** Circles drawn on screen: middle and size. */
const hulls = (page: Page) => page.locator('svg.map circle.hull').evaluateAll((cs) => cs.map((c) => ({ key: c.getAttribute('data-circle')!, x: +c.getAttribute('cx')!, y: +c.getAttribute('cy')!, r: +c.getAttribute('r')! })))
for (const [w, h, size] of [[1280, 720, 'laptop'], [393, 659, 'phone']] as const) for (const n of [3, 8, 15]) test(`${size} size, ${n} circles: circles never overlap; names clear of other circles and the top bar`, async ({ page }, info) => {
  await page.setViewportSize({ width: w, height: h })
  await start(page, n * 7, n, true, (i) => ({ tie: i % 4 ? 'weak' : 'strong', lastContact: i % 9 === 4 ? '2020-01-01' : '', ...(i % 11 === 3 ? { otherCircles: [`Group ${(i + 1) % n}`] } : {}) }))
  await page.waitForTimeout(1500)
  await page.screenshot({ path: info.outputPath('circles.png') })
  const all = await hulls(page)
  expect(all).toHaveLength(n)
  expect(all.flatMap((a, i) => all.slice(i + 1).filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r - .5).map((b) => `${a.key} / ${b.key}`))).toEqual([])
  const names = await page.locator('svg.map text.circlename').evaluateAll((ts) => ts.map((t) => { const r = t.getBoundingClientRect(); return { key: t.getAttribute('data-circle')!, x: r.x, y: r.y, width: r.width, height: r.height } }))
  const onCircle = (b: typeof names[0], c: typeof all[0]) => Math.hypot(Math.max(b.x, Math.min(c.x, b.x + b.width)) - c.x, Math.max(b.y, Math.min(c.y, b.y + b.height)) - c.y) < c.r
  expect(names.flatMap((b) => all.filter((c) => c.key !== b.key && onCircle(b, c)).map((c) => `${b.key} on ${c.key}`))).toEqual([])
  const bars = await topBar(page)
  expect(names.filter((b) => bars.some((t) => b.x < t.x + t.width && b.x + b.width > t.x && b.y < t.y + t.height && b.y + b.height > t.y)).map((b) => b.key)).toEqual([])
  expect(under(await balls(page), bars)).toEqual([])
})

test('bridges are always named, in both views, with their full name', async ({ page }) => {
  // Test0 and Test1 (Group 0 and 1) are the only ones who know people in Group 2 and Group 3: bridges
  await start(page, 40, 4, true, undefined, [[1, 3], [1, 7], [2, 4], [2, 8]])
  const bridges = ['Test0 Person0', 'Test1 Person1']
  const named = () => page.evaluate(() => [...document.querySelectorAll('svg.map text.name:not(.gone)')].map((t) => t.textContent).filter((t) => t)) // your own dot has no name label
  for (const v of ['Circles', 'People'] as const) {
    await view(page, v).click(); await page.waitForTimeout(1200)
    for (const b of bridges) await expect(map(page).getByRole('button', { name: new RegExp(`^${b}, `) })).toHaveClass(/bridge/)
    expect(await named()).toEqual(expect.arrayContaining(bridges))
  }
  await view(page, 'Circles').click(); await page.waitForTimeout(1200)
  expect((await named()).filter((n) => !bridges.includes(n!))).toEqual([]) // in Circles, only bridges have names
})

test('tapping a circle chooses it and zooms to it, without you in the box; its name does the same', async ({ page }, info) => {
  await start(page, 60, 6)
  const hull = page.locator('svg.map circle.hull[data-circle="group 2"]')
  const before = await hull.evaluate((c) => +c.getAttribute('r')!)
  // A spot inside the circle that is further than a tap's reach (22 px) from everyone.
  const spot = await hull.evaluate((c) => {
    const [cx, cy, r] = ['cx', 'cy', 'r'].map((a) => +c.getAttribute(a)!), dots = [...document.querySelectorAll('svg.map .dot3d circle.ball')].map((b) => { const q = b.getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2] })
    const spots = Array.from({ length: 72 }, (_, i) => [.5, .7, .85].map((f) => [cx + f * r * Math.cos(i / 12 * Math.PI), cy + f * r * Math.sin(i / 12 * Math.PI)])).flat()
    const room = (s: number[]) => Math.min(...dots.map((d) => Math.hypot(d[0] - s[0], d[1] - s[1])))
    return spots.sort((a, b) => room(b) - room(a))[0].concat(room(spots[0]))
  })
  expect(spot[2]).toBeGreaterThan(26)
  await page.mouse.click(spot[0], spot[1])
  await expect(card(page, 'Group 2')).toBeVisible()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: info.outputPath('zoomed.png') })
  const after = await hull.evaluate((c) => ({ x: +c.getAttribute('cx')!, y: +c.getAttribute('cy')!, r: +c.getAttribute('r')! }))
  expect(after.r).toBeGreaterThan(before * 1.3)
  const { width, height } = page.viewportSize()!
  expect(after.x > 0 && after.x < width && after.y > 0 && after.y < height).toBe(true)
  await card(page, 'Group 2').getByRole('button', { name: 'Close', exact: true }).click()
  await page.waitForTimeout(1500)
  const back = await hull.evaluate((c) => +c.getAttribute('r')!)
  expect(back).toBeLessThan(after.r)
  const name = (await page.locator('svg.map text.circlename[data-circle="group 2"]').boundingBox())!
  await page.mouse.click(name.x + name.width / 2, name.y + name.height / 2)
  await expect(card(page, 'Group 2')).toBeVisible()
  await page.waitForTimeout(1500)
  expect(await hull.evaluate((c) => +c.getAttribute('r')!)).toBeGreaterThan(back * 1.3)
})

test('zoomed all the way out, circle names do not overlap (one without room waits until you zoom in)', async ({ page }) => {
  for (const [n, c] of [[60, 6], [300, 12]]) {
    await start(page, n, c)
    for (let i = 0; i < 12; i++) { // a pinch out works the same way; phones in the test have no mouse wheel, so the event is sent to the map
      await page.locator('svg.map').evaluate((svg) => { const r = svg.getBoundingClientRect(); svg.dispatchEvent(new WheelEvent('wheel', { deltaY: 400, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, bubbles: true, cancelable: true })) })
      await page.waitForTimeout(60)
    }
    await page.waitForTimeout(1200)
    const names = await page.evaluate(() => [...document.querySelectorAll('svg.map text.circlename')].filter((e) => getComputedStyle(e).opacity !== '0').map((e) => { const r = e.getBoundingClientRect(); return { t: e.textContent, x: r.x, y: r.y, w: r.width, h: r.height } }))
    const over = names.flatMap((a, i) => names.slice(i + 1).filter((b) => !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y)).map((b) => `${a.t} / ${b.t}`))
    await page.screenshot({ path: test.info().outputPath(`far-${n}.png`) })
    expect(over, `${n} people`).toEqual([])
  }
})
