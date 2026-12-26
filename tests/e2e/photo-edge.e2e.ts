/// <reference types="node" />
import { expect, test, type Page } from '@playwright/test'
import { emptyData } from '../data/fixtures'

// Made-up people and pictures only (drawn in the browser).
test.use({ serviceWorkers: 'block' })

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const map = (page: Page) => page.getByRole('group', { name: 'Map of your people' })
const formPhoto = (page: Page) => page.getByRole('group', { name: 'Photo' }).locator('img')

/** Draws a made-up picture in the browser: `kind` picks what is in it. */
const draw = async (page: Page, w: number, h: number, kind: 'band' | 'noise' | 'clear', type = 'image/png') => Buffer.from(await page.evaluate(([w, h, kind, type]) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('2d')!
  if (kind === 'band') { g.fillStyle = '#c33'; g.fillRect(0, 0, w, h); g.fillStyle = '#36c'; const s = Math.min(w, h); g.fillRect((w - s) / 2, (h - s) / 2, s, s) }
  if (kind === 'noise') { const d = g.createImageData(w, h); for (let i = 0; i < d.data.length; i++) d.data[i] = Math.random() * 256; g.putImageData(d, 0, 0) }
  if (kind === 'clear') { g.fillStyle = '#36c'; g.fillRect(w / 3, h / 3, w / 3, h / 3) } // a logo on a see-through background
  return c.toDataURL(type as string).split(',')[1]
}, [w, h, kind, type] as const), 'base64')

/** The colour at a spot of an <img>, 0..1 across. */
const pixel = (img: ReturnType<typeof formPhoto>, fx: number, fy: number) => img.evaluate((i: HTMLImageElement, [fx, fy]) => {
  const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight
  const g = c.getContext('2d')!; g.drawImage(i, 0, 0)
  return [...g.getImageData(Math.floor(fx * (c.width - 1)), Math.floor(fy * (c.height - 1)), 1, 1).data].slice(0, 3)
}, [fx, fy])

async function newPerson(page: Page, name = 'Olga Test') {
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await button(page, 'Add a person').click()
  await page.getByLabel('Name', { exact: true }).fill(name)
}
const pick = (page: Page, buffer: Buffer, mimeType = 'image/png', name = 'pic.png') => page.getByLabel(/^(Add a photo|Change photo)$/).setInputFiles({ name, mimeType, buffer })
/** A JPEG data URL made in the browser, like the app makes them. */
const jpeg = (page: Page, colour: string) => page.evaluate((colour) => { const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d')!; g.fillStyle = colour; g.fillRect(0, 0, 256, 256); return c.toDataURL('image/jpeg', .8) }, colour)
const someone = (id: number, photo?: string) => ({ id, name: `Test${id} Person${id}`, circle: `Group ${id % 6}`, relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...(photo ? { photo } : {}) })
async function restore(page: Page, people: unknown[], links: number[][] = []) {
  await page.addInitScript(() => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString() })) })
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData, people, connections: links.map(([personA, personB], i) => ({ id: i + 1, personA, personB })) } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
}

for (const [w, h] of [[6000, 4000], [3000, 200], [200, 3000], [1, 1]]) test(`a ${w} x ${h} picture becomes a 256 px square from its middle`, async ({ page }) => {
  await newPerson(page)
  await pick(page, await draw(page, w, h, 'band'))
  await expect(formPhoto(page)).toBeVisible()
  const src = (await formPhoto(page).getAttribute('src'))!
  expect(src.length).toBeLessThanOrEqual(120_000)
  expect(await formPhoto(page).evaluate((i: HTMLImageElement) => [i.naturalWidth, i.naturalHeight])).toEqual([256, 256])
  for (const [x, y] of [[.5, .5], [.05, .05], [.95, .95]]) { const [r, , b] = await pixel(formPhoto(page), x, y); expect(b, `${x},${y}`).toBeGreaterThan(r) } // only the blue middle square is kept
})

test('a very busy picture (noise) still fits under 120 kB', async ({ page }) => {
  await newPerson(page)
  await pick(page, await draw(page, 1500, 1500, 'noise'))
  await expect(formPhoto(page)).toBeVisible()
  expect((await formPhoto(page).getAttribute('src'))!.length).toBeLessThanOrEqual(120_000)
})

test('a see-through picture (logo, screenshot) does not get a black background', async ({ page }) => {
  await newPerson(page)
  await pick(page, await draw(page, 600, 600, 'clear'))
  await expect(formPhoto(page)).toBeVisible()
  const corner = await pixel(formPhoto(page), .02, .02)
  expect(Math.max(...corner), `corner is rgb(${corner})`).toBeGreaterThan(60)
})

for (const [label, mimeType, name, buffer] of [
  ['an iPhone HEIC file the browser cannot read', 'image/heic', 'IMG_0001.HEIC', Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypheic\0\0\0\0mif1heic'), Buffer.alloc(200)])],
  ['a cut-off JPEG', 'image/jpeg', 'half.jpg', Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1])],
  ['an empty file', 'image/png', 'empty.png', Buffer.alloc(0)],
] as const) test(`${label} gives the plain message where the user is looking, and keeps the old photo`, async ({ page }) => {
  await newPerson(page)
  await pick(page, await draw(page, 300, 300, 'band'))
  const before = await formPhoto(page).getAttribute('src')
  await pick(page, buffer as Buffer, mimeType, name)
  const message = page.getByText('This picture could not be used. Try another one.')
  await expect(message).toBeVisible()
  await expect(formPhoto(page)).toHaveAttribute('src', before!)
  await expect(message).toBeInViewport() // the photo button is near the top; the message must not be off screen at the bottom
})

test('editing a person keeps their photo; deleting them takes it away', async ({ page }) => {
  await newPerson(page)
  await pick(page, await draw(page, 400, 300, 'band'))
  const src = (await formPhoto(page).getAttribute('src'))!
  await button(page, 'Save').click()
  await page.getByText(/^More about /).click(); await button(page, 'Edit').click()
  await expect(formPhoto(page)).toHaveAttribute('src', src)
  await page.getByLabel('Name', { exact: true }).fill('Olga Testova')
  await button(page, 'Save').click()
  await expect(page.getByRole('heading', { name: 'Olga Testova' })).toBeVisible()
  await expect(page.locator('.profile .face img')).toHaveAttribute('src', src)
  page.on('dialog', (d) => d.accept())
  await page.getByText(/^More about /).click(); await button(page, 'Edit').click()
  await button(page, 'Delete this person').click()
  await expect(page.getByRole('heading', { name: 'Olga Testova' })).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => new Promise<number>((ok) => { const r = indexedDB.open('network-map'); r.onsuccess = () => { const q = r.result.transaction('people').objectStore('people').count(); q.onsuccess = () => ok(q.result) } }))).toBe(0)
})

test('Remove photo with the keyboard keeps the focus on the photo row', async ({ page }) => {
  await newPerson(page)
  await pick(page, await draw(page, 300, 300, 'band'))
  await button(page, 'Remove photo').focus()
  await page.keyboard.press('Enter')
  await expect(formPhoto(page)).toHaveCount(0)
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY')
})

test('the photo button can be reached with Tab and shows a focus ring', async ({ page }) => {
  await newPerson(page)
  await page.getByLabel('Name', { exact: true }).focus()
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => (document.activeElement as HTMLInputElement).type)).toBe('file')
  const ring = await page.locator('label.file').evaluate((l) => getComputedStyle(l).outlineStyle)
  expect(ring).not.toBe('none')
  expect((await page.locator('label.file').boundingBox())!.height).toBeGreaterThanOrEqual(44)
})

test('screen readers skip the photo but still read the name', async ({ page }) => {
  await newPerson(page)
  await pick(page, await draw(page, 300, 300, 'band'))
  expect(await page.getByRole('group', { name: 'Photo' }).ariaSnapshot()).not.toMatch(/img/)
  await button(page, 'Save').click()
  expect(await page.locator('.profile').ariaSnapshot()).not.toMatch(/- img/)
  await expect(page.getByRole('heading', { name: 'Olga Test' })).toBeVisible()
  await button(page, 'People').click(); await button(page, 'Map').click()
  const ball = map(page).getByRole('button', { name: /^Olga Test/ })
  await expect(ball).toBeVisible()
  expect(await ball.ariaSnapshot()).not.toMatch(/img/)
})

test('dark mode at 320 px: the photo row fits and the tap areas stay 44 px', async ({ page }, info) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 320, height: 568 })
  await newPerson(page, 'Maximiliana-Josefiina Testinen-Esimerkkinen')
  await pick(page, await draw(page, 300, 300, 'band'))
  await expect(formPhoto(page)).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  for (const b of [page.locator('label.file'), button(page, 'Remove photo')]) { const r = (await b.boundingBox())!; expect(r.height).toBeGreaterThanOrEqual(44); expect(r.x + r.width).toBeLessThanOrEqual(320) }
  await page.screenshot({ path: info.outputPath('dark320.png'), fullPage: true })
})

test('a restored backup with photos: 60 people; photos on bridges always, on others once zoomed in, always inside the dot', async ({ page }, info) => {
  await page.goto('')
  const colours = await Promise.all(['#c33', '#3a6', '#36c'].map((c) => jpeg(page, c)))
  // Test1..Test4 are each the only one who knows people in another circle: bridges. Every second person has a photo, so two bridges with and two without.
  await restore(page, Array.from({ length: 60 }, (_, i) => someone(i + 1, i % 2 ? colours[i % 3] : undefined)), [[1, 3], [1, 9], [2, 4], [2, 10], [3, 5], [3, 11], [4, 6], [4, 12]])
  await button(page, 'Map').click()
  await expect(map(page).getByRole('button', { name: /^Test\d+ Person/ })).toHaveCount(60)
  await page.waitForTimeout(1500)
  const balls = () => page.evaluate(() => [...document.querySelectorAll('svg.map .dot3d[role=button]')].filter((g) => /^Test/.test(g.getAttribute('aria-label')!)).map((g) => {
    const ball = g.querySelector(':scope > circle.ball')!.getBoundingClientRect(), photo = g.querySelector('image.photo'), img = photo?.getBoundingClientRect()
    return { bridge: g.classList.contains('bridge'), photo: !!img, shown: photo?.getAttribute('visibility') === 'visible', inside: !img || (img.width <= ball.width + .5 && Math.abs(img.x + img.width / 2 - (ball.x + ball.width / 2)) < 1), clipped: !img || getComputedStyle(photo!).clipPath !== 'none', text: g.querySelector('text.initial')!.textContent }
  }))
  const fitted = await balls()
  expect(fitted.filter((b) => b.photo)).toHaveLength(30)
  expect(fitted.filter((b) => b.bridge)).toHaveLength(4)
  expect(fitted.every((b) => b.inside && b.clipped)).toBe(true)
  expect(fitted.filter((b) => b.photo).every((b) => b.text === '')).toBe(true)
  expect(fitted.filter((b) => b.photo && b.bridge).every((b) => b.shown)).toBe(true)
  expect(fitted.filter((b) => b.photo && !b.bridge).some((b) => b.shown)).toBe(false) // too small to show at first
  expect(fitted.filter((b) => !b.photo && b.bridge).every((b) => b.text !== '')).toBe(true) // initials instead
  expect(fitted.filter((b) => !b.bridge).every((b) => b.text === '')).toBe(true) // ordinary people: no initials
  await page.screenshot({ path: info.outputPath('crowded.png') })
  // Zoom in far (past 2.4 times the fitted size): photos show on everyone who has one.
  for (let i = 0; i < 3; i++) await page.evaluate(() => document.querySelector('svg.map')!.dispatchEvent(new WheelEvent('wheel', { deltaY: -300, clientX: innerWidth / 2, clientY: innerHeight / 2, bubbles: true, cancelable: true })))
  await page.waitForTimeout(800)
  const zoomed = await balls()
  expect(zoomed.filter((b) => b.photo).every((b) => b.shown)).toBe(true)
  expect(zoomed.every((b) => b.inside && b.clipped)).toBe(true)
  await page.screenshot({ path: info.outputPath('zoomed.png') })
})

test('a backup with a photo that is not a JPEG is refused and nothing is replaced', async ({ page }) => {
  await restore(page, [someone(1)])
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData, people: [someone(2, 'data:image/svg+xml;base64,PHN2Zz4=')] } })) })
  await expect(page.getByText('This backup is damaged and cannot be read. Nothing was changed.')).toBeVisible()
  await expect(page.getByText('Saved on this device: 1 people')).toBeVisible()
  await button(page, 'Map').click(); await button(page, 'Menu').click(); await button(page, 'People').click()
  await expect(button(page, /^Test1 Person1/)).toBeVisible()
  await expect(button(page, /^Test2 Person2/)).toHaveCount(0)
})
