import { expect, test, type Page } from '@playwright/test'
import { makeReal } from './real'

// Milestone 17 edge cases for the reconnect nudge card. Made-up sample people only.
test.use({ serviceWorkers: 'block' })
test.slow()

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const card = (page: Page) => page.getByRole('region', { name: /^Get back in touch with / })
const LONG = 'Planning a long winter walking trip along the old coastal path with a borrowed tent and a very detailed list. '.repeat(6) + 'Supercalifragilisticexpialidocious'.repeat(4)

/** Changes every person (extra name, need) and/or adds a due ask, straight in the app's database (no eval: the page's CSP forbids it). */
const idb = (page: Page, o: { suffix?: string; need?: string; ask?: boolean }) => page.evaluate((o) => new Promise<void>((ok, fail) => {
  const r = indexedDB.open('network-map')
  r.onsuccess = () => {
    const db = r.result
    const tx = db.transaction(['people', 'asks'], 'readwrite')
    const people = tx.objectStore('people')
    people.getAll().onsuccess = (e) => {
      const all = (e.target as IDBRequest<Record<string, unknown>[]>).result
      if (o.ask) tx.objectStore('asks').put({ id: 900, taskId: 900, personId: all[0].id, skillId: 1, size: 'advice', message: '', dateSent: '2000-01-01', outcome: null, thanked: false, contactBefore: null, referralPersonId: null })
      if (o.need) for (const p of all) people.put({ ...p, name: `${p.name}${o.suffix ?? ''}`, need: o.need })
    }
    tx.oncomplete = () => { db.close(); ok() }; tx.onerror = () => fail(tx.error)
  }
}), o)
const settings = (page: Page, s: Record<string, unknown>) => page.evaluate((s) => {
  const k = 'network-map-settings'
  localStorage.setItem(k, JSON.stringify({ ...JSON.parse(localStorage.getItem(k) ?? '{}'), ...s }))
}, s)

async function sample(page: Page, { backedUp = true } = {}) {
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await button(page, 'Load sample people').click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await makeReal(page) // real people, so the backup reminder shows as before
  await button(page, 'Map').click(); await button(page, 'Later').click()
  await settings(page, { nudgeFrom: '2000-01-01', ...backedUp ? { lastBackup: new Date().toISOString() } : { backupLater: { at: '', people: 0 } } }) // not backed up: as if "Later" was never pressed
}

test('order: backup reminder, then "did you hear from", then the nudge; never two at once', async ({ page }) => {
  await sample(page, { backedUp: false })
  await idb(page, { ask: true })
  await page.reload()
  await expect(page.getByText(/Did you hear from/)).toHaveCount(0)
  await expect(card(page)).toHaveCount(0)
  await button(page, 'Later').click() // backup reminder
  await expect(page.getByText(/Did you hear from/)).toBeVisible()
  await expect(card(page)).toHaveCount(0)
  await button(page, 'Later').click() // the check
  await expect(card(page)).toBeVisible()
  await expect(page.getByText(/Did you hear from/)).toHaveCount(0)
  await expect(button(page, 'Add a project')).toHaveCount(0)
})

test('keyboard and screen reader: a labelled region with a heading; every button reachable with Tab and works with Enter', async ({ page }) => {
  await sample(page)
  await page.reload()
  await expect(card(page)).toBeVisible()
  await expect(card(page).getByRole('heading', { level: 2 })).toHaveText(/^Get back in touch with .+\?$/)
  const want = ['I got in touch', 'Not this week', 'Open their page', 'Later']
  const seen = new Set<string>()
  for (let i = 0; i < 80 && seen.size < want.length; i++) {
    await page.keyboard.press('Tab')
    const name = await page.evaluate(() => document.activeElement?.closest('section.sheet') ? (document.activeElement as HTMLElement).innerText.trim() : '')
    if (want.includes(name)) seen.add(name)
  }
  expect([...seen].sort()).toEqual([...want].sort())
  await button(page, 'Not this week').focus(); await page.keyboard.press('Enter')
  await expect(card(page)).toHaveCount(0)
})

test('very long texts on a 320 px iPhone: the card fits, buttons are 44 px and nothing is hidden behind it', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await sample(page)
  await idb(page, { suffix: ' Longsurname-Doublebarrelled', need: LONG })
  await page.reload()
  const c = card(page)
  await expect(c).toBeVisible()
  await expect(c).toContainText('Supercalifragilistic')
  await c.evaluate((e) => Promise.all(e.getAnimations().map((a) => a.finished))) // it rises into place
  const box = (await c.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(320)
  expect(box.y).toBeGreaterThanOrEqual(0); expect(box.y + box.height).toBeLessThanOrEqual(568)
  expect(await c.evaluate((e) => [e.scrollWidth, e.clientWidth, [...e.querySelectorAll('*')].filter((k) => k.getBoundingClientRect().right > e.getBoundingClientRect().right).map((k) => `${k.tagName}.${k.className}`)])).toEqual([expect.any(Number), expect.any(Number), []]) // no sideways scrolling
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  for (const name of ['I got in touch', 'Not this week', 'Open their page', 'Later']) {
    const b = c.getByRole('button', { name, exact: true })
    await b.scrollIntoViewIfNeeded()
    const r = (await b.boundingBox())!
    expect(r.height, name).toBeGreaterThanOrEqual(44); expect(r.width, name).toBeGreaterThanOrEqual(44)
    expect(await b.evaluate((e) => { const r = e.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!hit && e.contains(hit) }), name).toBe(true)
  }
  const menu = button(page, 'Menu') // the corner buttons stay free to tap
  expect(await menu.evaluate((e) => { const r = e.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return !!hit && e.contains(hit) })).toBe(true)
})

test('"I got in touch" while saving fails: a message, the card stays, nothing changes', async ({ page }) => {
  await sample(page)
  await page.reload()
  const heading = await card(page).getByRole('heading').textContent()
  await page.evaluate(() => {
    const w = window as unknown as { put: typeof IDBObjectStore.prototype.put; upd: typeof IDBCursor.prototype.update }
    w.put = IDBObjectStore.prototype.put; w.upd = IDBCursor.prototype.update
    IDBObjectStore.prototype.put = function () { throw new DOMException('full', 'QuotaExceededError') }
    IDBCursor.prototype.update = function () { throw new DOMException('full', 'QuotaExceededError') }
  })
  const said: string[] = []
  page.on('dialog', (d) => { said.push(d.message()); d.accept() })
  await button(page, 'I got in touch').click()
  await expect.poll(() => said).toEqual(['That did not work. Nothing was changed.'])
  await expect(card(page).getByRole('heading')).toHaveText(heading!)
  await page.evaluate(() => {
    const w = window as unknown as { put: typeof IDBObjectStore.prototype.put; upd: typeof IDBCursor.prototype.update }
    IDBObjectStore.prototype.put = w.put; IDBCursor.prototype.update = w.upd
  })
  await page.reload()
  await expect(card(page).getByRole('heading')).toHaveText(heading!) // still unhandled
})

test('the map still rests while the card is shown', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { rafs: number }
    w.rafs = 0
    const raf = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = (f) => { w.rafs++; return raf(f) }
  })
  await sample(page)
  await page.reload()
  await expect(card(page)).toBeVisible()
  await page.waitForTimeout(2500)
  const a = await page.evaluate(() => (window as unknown as { rafs: number }).rafs)
  await page.waitForTimeout(1000)
  expect(await page.evaluate(() => (window as unknown as { rafs: number }).rafs) - a).toBe(0)
})

// Known bug: deletePerson removes the nudge (src/data/people.ts:137), so getNudge picks someone else the same week (src/data/nudges.ts:30-37). Flip to test() when fixed.
test('the nudged person is deleted mid-week: the card goes and nobody else is suggested that week', async ({ page }) => {
  await sample(page)
  await page.reload()
  const name = (await card(page).getByRole('heading').textContent())!.replace(/^Get back in touch with |\?$/g, '')
  await button(page, 'Open their page').click()
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
  page.on('dialog', (d) => d.accept())
  await page.getByText(/^More about /).click(); await button(page, 'Edit').click()
  await button(page, 'Delete this person').click()
  await expect(page.getByRole('heading', { name, level: 1 })).toHaveCount(0)
  await page.goto('')
  await expect(button(page, 'Add a project').or(card(page))).toBeVisible()
  await page.waitForTimeout(1500) // let the nudge load before checking that there is none
  await expect(card(page)).toHaveCount(0)
})
