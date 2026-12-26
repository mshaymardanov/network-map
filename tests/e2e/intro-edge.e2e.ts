import { expect, test, type Page } from '@playwright/test'
import { makeReal } from './real'

// Milestone 18 edge cases for the introduction card. Made-up sample people only.
test.use({ serviceWorkers: 'block' })
test.slow()

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const intro = (page: Page) => page.getByRole('region', { name: /^Introduce .+ and .+\?$/ })
const LONG = 'Looking for a venue for a long weekend festival of tiny paper boats and very slow folk songs by the harbour. '.repeat(5) + 'Pneumonoultramicroscopicsilicovolcanoconiosis'.repeat(3)

/** Straight in the app's database (no eval: the page's CSP forbids it): optional changes to people by name, and nudges to add. */
const idb = (page: Page, o: { people?: Record<string, Record<string, unknown>>; nudges?: { names: string[]; type: string; dateShown: string; actedOn: boolean }[] }) => page.evaluate((o) => new Promise<void>((ok, fail) => {
  const r = indexedDB.open('network-map')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['people', 'nudges'], 'readwrite')
    const people = tx.objectStore('people')
    people.getAll().onsuccess = (e) => {
      const all = (e.target as IDBRequest<Record<string, unknown>[]>).result
      const id = (name: string) => all.find((p) => p.name === name)!.id
      for (const n of o.nudges ?? []) tx.objectStore('nudges').add({ type: n.type, personIds: n.names.map(id), reason: 'helps', dateShown: n.dateShown, actedOn: n.actedOn })
      for (const [name, change] of Object.entries(o.people ?? {})) people.put({ ...all.find((p) => p.name === name), ...change })
    }
    tx.oncomplete = () => { db.close(); ok() }; tx.onerror = () => fail(tx.error)
  }
}), o)
const today = () => new Date().toLocaleDateString('sv')

/** Sample people, nudges allowed, backed up, and last week's card was a reconnect, so this week's is an introduction. */
async function sample(page: Page, o: Parameters<typeof idb>[1] = {}) {
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await makeReal(page) // real people, so the backup reminder shows as before
  await button(page, 'Map').click(); await button(page, 'Later').click()
  await page.evaluate(() => {
    const k = 'network-map-settings'
    localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) ?? '{}'), nudgeFrom: '2000-01-01', lastBackup: new Date().toISOString() }))
  })
  await idb(page, { ...o, nudges: o.nudges ?? [{ names: ['Ben Okafor'], type: 'reconnect', dateShown: '2000-01-01', actedOn: true }] })
  await page.reload()
}
const links = (page: Page) => page.evaluate(() => new Promise<number>((ok) => {
  const r = indexedDB.open('network-map')
  r.onsuccess = () => { const q = r.result.transaction('connections').objectStore('connections').count(); q.onsuccess = () => { r.result.close(); ok(q.result) } }
}))
const tappable = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).evaluate((e) => { const r = e.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!hit && e.contains(hit) })

test('the introduction card: Lena and Sana; "I introduced them" shows on the map at once', async ({ page }) => {
  await sample(page)
  await expect(page.getByRole('region', { name: 'Introduce Lena Berg and Sana Pohl?' })).toBeVisible()
  await button(page, 'I introduced them').click()
  await expect(intro(page)).toHaveCount(0)
  await page.getByRole('group', { name: 'Map of your people' }).getByRole('button', { name: /^Lena Berg, / }).first().focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('.sheet')).toContainText('Knows (13)') // 12 before, now Sana too, without a reload
})

test('one of the pair deleted mid-week: the card goes and nobody else is suggested that week', async ({ page }) => {
  await sample(page)
  await expect(intro(page)).toBeVisible()
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await page.getByRole('link', { name: /Sana Pohl/ }).or(page.getByRole('button', { name: /Sana Pohl/ })).first().click()
  await expect(page.getByRole('heading', { name: 'Sana Pohl', level: 1 })).toBeVisible()
  page.on('dialog', (d) => d.accept())
  await page.getByText(/^More about /).click(); await button(page, 'Edit').click()
  await button(page, 'Delete this person').click()
  await expect(page.getByRole('heading', { name: 'Sana Pohl', level: 1 })).toHaveCount(0)
  await page.goto('')
  await expect(button(page, 'Add a project')).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(intro(page)).toHaveCount(0)
  await expect(page.getByRole('region', { name: /^Get back in touch with / })).toHaveCount(0)
})

for (const names of [['Lena Berg'], ['Lena Berg', 'Sana Pohl', 'Ben Okafor']]) {
  // Known bug (one person): Home.tsx:186 reads b.name of undefined; backup.ts:38 and nudges.ts:58-61 let it through. Remove test.fail when fixed.
  test(`a restored introduction with ${names.length} people does not break the home screen`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await sample(page, { nudges: [{ names, type: 'introduce', dateShown: today(), actedOn: false }] })
    await expect(button(page, 'Menu')).toBeVisible()
    await expect(button(page, 'Add a project').or(intro(page))).toBeVisible()
    await page.waitForTimeout(1000)
    expect(errors).toEqual([])
  })
}

test('very long names and texts on a 320 px iPhone: two faces and the heading fit, buttons 44 px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto('')
  await sample(page, {
    people: {
      'Lena Berg': { name: 'Lena Berg-Longsurname-Doublebarrelled-Vonderwaterkant', need: LONG },
      'Sana Pohl': { name: 'Sana Pohl-Anotherverylongsurname-Ofthenorthernharbour', reach: ['Event venues for very large and very small gatherings along the whole coastline', 'Harbour businesses'] },
    },
  })
  const c = intro(page)
  await expect(c).toBeVisible()
  await expect(c).toContainText('Pneumonoultramicroscopic')
  await c.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished)))
  const box = (await c.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(320)
  expect(box.y).toBeGreaterThanOrEqual(0); expect(box.y + box.height).toBeLessThanOrEqual(568)
  expect(await c.evaluate((e) => [...e.querySelectorAll('*')].filter((k) => k.getBoundingClientRect().right > e.getBoundingClientRect().right + 0.5).map((k) => `${k.tagName}.${k.className}`))).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  const head = c.locator('.head')
  const faces = await head.evaluate((h) => [...h.children].filter((k) => k.tagName !== 'H2').map((k) => { const r = k.getBoundingClientRect(); return [r.width, r.right] }))
  expect(faces).toHaveLength(2)
  const right = (await head.boundingBox())!
  for (const [w, r] of faces) { expect(w).toBeGreaterThan(20); expect(r).toBeLessThanOrEqual(right.x + right.width + 0.5) }
  const h2 = (await c.getByRole('heading', { level: 2 }).boundingBox())!
  expect(h2.width).toBeGreaterThan(80) // the heading is not squeezed into a sliver beside the faces
  for (const name of ['I introduced them', 'Not this week', 'Later']) {
    const b = c.getByRole('button', { name, exact: true })
    await b.scrollIntoViewIfNeeded()
    const r = (await b.boundingBox())!
    expect(r.height, name).toBeGreaterThanOrEqual(44); expect(r.width, name).toBeGreaterThanOrEqual(44)
    expect(await tappable(page, name), name).toBe(true)
  }
  expect(await tappable(page, 'Menu')).toBe(true)
})

test('"I introduced them" while saving fails: a message, the card stays, no link added', async ({ page }) => {
  await sample(page)
  await expect(intro(page)).toBeVisible()
  const before = await links(page)
  await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>
    w.put = IDBObjectStore.prototype.put; w.add = IDBObjectStore.prototype.add; w.upd = IDBCursor.prototype.update
    const full = function () { throw new DOMException('full', 'QuotaExceededError') }
    IDBObjectStore.prototype.put = full; IDBObjectStore.prototype.add = full; IDBCursor.prototype.update = full
  })
  const said: string[] = []
  page.on('dialog', (d) => { said.push(d.message()); d.accept() })
  await button(page, 'I introduced them').click()
  await expect.poll(() => said).toEqual(['That did not work. Nothing was changed.'])
  await expect(intro(page)).toBeVisible()
  await page.evaluate(() => {
    const w = window as unknown as Record<string, never>
    IDBObjectStore.prototype.put = w.put; IDBObjectStore.prototype.add = w.add; IDBCursor.prototype.update = w.upd
  })
  await page.reload()
  await expect(page.getByRole('region', { name: 'Introduce Lena Berg and Sana Pohl?' })).toBeVisible() // still unhandled
  expect(await links(page)).toBe(before)
})

test('the map still rests while the introduction card is shown', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { rafs: number }
    w.rafs = 0
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (f) => { w.rafs++; return raf(f) }
  })
  await sample(page)
  await expect(intro(page)).toBeVisible()
  await page.waitForTimeout(2500)
  const a = await page.evaluate(() => (window as unknown as { rafs: number }).rafs)
  await page.waitForTimeout(1000)
  expect(await page.evaluate(() => (window as unknown as { rafs: number }).rafs) - a).toBe(0)
})
