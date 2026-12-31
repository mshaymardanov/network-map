/// <reference types="node" />
import { expect, test, type Page, type Route } from '@playwright/test'
import { openPeople } from './open-people'
import { preview } from 'vite'

const person = (name: string, more = {}) => ({ name, organisation: '', relationship: 'work', role: '', example: '', skills: [] as object[], contacts: [] as object[], ...more })
const project = (name: string, people: object[]) => ({ name, description: '', start: '', end: '', people })
const sse = (answer: unknown) => [
  ['message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }],
  ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }],
  ['content_block_delta', { index: 0, delta: { type: 'text_delta', text: JSON.stringify(answer) } }],
  ['content_block_stop', { index: 0 }],
  ['message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 2 } }],
  ['message_stop', {}],
].map(([type, d]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...(d as object) })}\n\n`).join('')

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
const reply = (route: Route, answer: unknown) => route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: sse(answer) }).catch(() => {})
async function claude(page: Page, answer: (n: number, route: Route) => unknown) {
  let n = 0
  await page.addInitScript(() => localStorage.setItem('network-map-settings', JSON.stringify({ apiKey: 'test-key' })))
  await page.route('https://api.anthropic.com/**', (route) => route.request().method() === 'OPTIONS' ? route.fulfill({ status: 204, headers: cors }) : answer(++n, route))
}
const add = (page: Page) => page.getByRole('button', { name: /^Add (a|my first) project$/ }).click()
const read = async (page: Page, text = 'Ana Test sorted the budget') => {
  await page.getByLabel(/Tell it like you would tell a friend/).fill(text)
  await page.getByRole('button', { name: 'Read this project' }).click()
}
const save = (page: Page) => page.getByRole('button', { name: 'Save', exact: true })
const added = (page: Page) => expect(page.getByText(/ added from /)).toBeVisible() // saving goes back to the map with a note
/** After saving: the note on the map, then the People list. */
const people = async (page: Page) => {
  await added(page)
  await page.getByRole('button', { name: 'Menu' }).click(); await page.getByRole('navigation').getByRole('button', { name: 'People', exact: true }).click()
}
const count = (page: Page, table: string) => page.evaluate(async (table) => {
  const name = (await indexedDB.databases())[0].name!
  const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open(name); r.onsuccess = () => ok(r.result) })
  try { return await new Promise<number>((ok) => { const r = db.transaction(table).objectStore(table).count(); r.onsuccess = () => ok(r.result) }) } finally { db.close() }
}, table)

test.describe('without the service worker', () => {
  test.use({ serviceWorkers: 'block' })

  test('Stop keeps the text, ignores the late answer, and reading again works', async ({ page }) => {
    let held: Route
    await claude(page, (n, route) => { if (n === 1) held = route; else return reply(route, { projects: [project('Second', [])] }) })
    await page.goto(''); await add(page)
    await read(page)
    await expect.poll(() => !!held).toBe(true)
    await page.getByRole('button', { name: 'Stop' }).click()
    await expect(page.getByLabel(/Tell it like you would tell a friend/)).toHaveValue('Ana Test sorted the budget')
    await expect(page.getByRole('alert')).toHaveText('')
    await reply(held!, { projects: [project('First', [])] })
    await page.waitForTimeout(300)
    await expect(page.getByLabel('Project name')).toBeHidden()
    await page.getByRole('button', { name: 'Read this project' }).click()
    await expect(page.getByLabel('Project name')).toHaveValue('Second')
  })

  test('leaving during reading asks first, then nothing comes back later', async ({ page }) => {
    let held: Route
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await claude(page, (_, route) => { held = route })
    await page.goto(''); await add(page)
    await read(page)
    await expect.poll(() => !!held).toBe(true)
    page.once('dialog', (d) => d.dismiss())
    await page.getByRole('button', { name: 'Map', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Stop' })).toBeVisible()
    page.once('dialog', (d) => d.accept())
    await page.getByRole('button', { name: 'Map', exact: true }).click()
    await add(page)
    await reply(held!, { projects: [project('Late', [])] })
    await page.waitForTimeout(300)
    await expect(page.getByLabel('Project name')).toBeHidden()
    expect(errors).toEqual([])
  })

  test('a failed save keeps everything on screen, saves nothing, and can be repeated', async ({ page }) => {
    await claude(page, (_, route) => reply(route, { projects: [project('Fair', [person('Ana Test'), person('Bo Test')])] }))
    await page.goto(''); await add(page)
    await read(page)
    await openPeople(page)
    await page.getByLabel('What they did in this project').first().fill('Typed by hand')
    await page.evaluate(() => {
      const w = window as unknown as { real: typeof IDBObjectStore.prototype.add }
      w.real = IDBObjectStore.prototype.add
      IDBObjectStore.prototype.add = function (...a) { if (this.name === 'projectMembers') throw new DOMException('full', 'QuotaExceededError'); return w.real.apply(this, a) }
    })
    await save(page).click()
    await expect(page.getByRole('alert')).toHaveText('That did not work. Nothing was changed.')
    expect([await count(page, 'projects'), await count(page, 'people')]).toEqual([0, 0])
    await expect(page.getByLabel('What they did in this project').first()).toHaveValue('Typed by hand')
    await page.evaluate(() => { IDBObjectStore.prototype.add = (window as unknown as { real: typeof IDBObjectStore.prototype.add }).real })
    await save(page).click()
    await people(page)
    await expect(page.getByRole('listitem')).toHaveCount(2)
  })

  test('a CV with several projects: unticked parts are left out, double tap saves once', async ({ page }) => {
    await claude(page, (_, route) => reply(route, { projects: [project('One', [person('Ana Test')]), project('Two', [person('ana  test'), person('Bo Test')]), project('Three', [person('Cy Test')])] }))
    await page.goto(''); await add(page)
    await read(page)
    await page.getByLabel('Save this project').nth(2).uncheck()
    await save(page).dblclick()
    await people(page)
    await expect(page.getByRole('listitem')).toHaveCount(2)
    await expect(page.getByText('Cy Test')).toBeHidden()
    expect([await count(page, 'projects'), await count(page, 'projectMembers')]).toEqual([2, 3])
  })

  test('a person filled in without a name is not dropped silently', async ({ page }) => {
    await page.goto(''); await add(page)
    await page.getByRole('button', { name: 'Fill it in myself' }).click()
    await page.getByLabel('Project name').fill('Choir trip')
    await page.getByLabel('What they did in this project').fill('Booked the bus')
    await page.getByLabel('Skill', { exact: true }).fill('Travel plans')
    await save(page).click()
    await page.waitForTimeout(500)
    await expect(page.getByLabel('What they did in this project')).toHaveValue('Booked the bus', { timeout: 500 })
  })

  test('two known people with one name: either can be chosen', async ({ page }) => {
    await claude(page, (_, route) => reply(route, { projects: [project('Fair', [person('Ana Test', { organisation: 'Choir' })])] }))
    page.on('dialog', (d) => d.accept())
    await page.goto('')
    for (const circle of ['Bakery', 'Choir']) {
      await add(page)
      await read(page)
      await openPeople(page)
      const same = page.getByLabel(/Same person as/)
      if (circle === 'Choir') await same.uncheck()
      await page.getByLabel('Where you know them from').fill(circle)
      await save(page).click()
      await added(page)
      const later = page.getByRole('button', { name: 'Later' })
      if (await later.isVisible()) await later.click()
    }
    await add(page)
    await read(page)
    await expect(page.getByLabel('Project name')).toBeVisible()
    await expect(page.getByText(/\(Choir\)/)).toBeVisible({ timeout: 1000 })
  })

  test('"same person" stays unticked when the name is edited', async ({ page }) => {
    await claude(page, (_, route) => reply(route, { projects: [project('Fair', [person('Ana Test')])] }))
    await page.goto(''); await add(page)
    await read(page); await save(page).click()
    await added(page)
    await add(page); await read(page)
    await page.getByLabel(/Same person as/).uncheck()
    await page.getByLabel('Name', { exact: true }).fill('Ana Test ')
    await expect(page.getByLabel(/Same person as/)).not.toBeChecked({ timeout: 500 })
  })

  test('a known person keeps their saved skill level, whatever Claude guesses', async ({ page }) => {
    await claude(page, (n, route) => reply(route, { projects: [project('Fair', [person('Ana Test', { skills: [{ label: 'Budgeting', level: n === 1 ? 4 : 1, example: '' }] })])] }))
    await page.goto(''); await add(page)
    await read(page); await save(page).click()
    await added(page)
    await add(page); await read(page)
    await expect(page.getByLabel('How good at Budgeting')).toHaveValue('4')
  })

  for (const screen of ['check', 'people'] as const) test(`long names fit at 320 px: ${screen} screen`, async ({ page }, info) => {
    const long = 'Maximiliana-Alexandrina Wolfeschlegelsteinhausenbergerdorff'
    await claude(page, (_, route) => reply(route, { projects: [project('Fair', [person(long, { organisation: 'Donaudampfschifffahrtsgesellschaft', skills: [{ label: 'Rechtsschutzversicherungsgesellschaften', level: 2, example: long }], contacts: [{ kind: 'email', value: `${long.replace(' ', '.')}@example.com` }] })])] }))
    await page.setViewportSize({ width: 320, height: 568 })
    await page.goto(''); await add(page)
    await read(page)
    await expect(page.getByLabel('Project name')).toBeVisible()
    if (screen === 'people') { await save(page).click(); await people(page); await expect(page.getByRole('listitem')).toBeVisible() }
    await page.screenshot({ path: info.outputPath(`${screen}.png`), fullPage: true })
    expect(await page.evaluate(() => {
      const card = document.querySelector('.leaf')!.getBoundingClientRect().right
      return [...document.querySelectorAll('.leaf :not(.hidden, fieldset)')].filter((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect().right > card }).map((e) => e.outerHTML.slice(0, 80))
    })).toEqual([])
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
})

const pdf = (() => {
  const stream = 'BT /F1 18 Tf 50 700 Td (Ana Test sorted the budget) Tj ET'
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${stream.length}>>\nstream\n${stream}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>']
  return { name: 'x.pdf', mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4\n${objects.map((o, i) => `${i + 1} 0 obj\n${o}\nendobj\n`).join('')}trailer\n<</Size 6/Root 1 0 R>>\n%%EOF`) }
})()

test('server stopped after first load: a PDF still opens, and the Claude button says it is offline', async ({ page }) => {
  // Cuts Claude off inside the page: routes can miss requests when a service worker runs.
  await page.addInitScript(() => {
    localStorage.setItem('network-map-settings', JSON.stringify({ apiKey: 'test-key' }))
    const real = window.fetch
    window.fetch = (...a) => String(a[0] instanceof Request ? a[0].url : a[0]).includes('api.anthropic.com') ? Promise.reject(new TypeError('Failed to fetch')) : real(...a)
  })
  const server = await preview({ preview: { port: 0, host: 'localhost' }, logLevel: 'silent' })
  const url = `http://localhost:${(server.httpServer.address() as { port: number }).port}/network-map/`
  try {
    await page.goto(url)
    await page.evaluate(async () => { await navigator.serviceWorker.ready })
  } finally { (server.httpServer as import('node:http').Server).closeAllConnections(); await server.close() }
  await page.goto(url)
  await add(page)
  await page.getByLabel('Open a PDF').setInputFiles(pdf)
  await expect(page.getByLabel(/Tell it like you would tell a friend/)).toHaveValue('Ana Test sorted the budget')
  await page.getByRole('button', { name: 'Read this project' }).click()
  await expect(page.getByText('Claude could not be reached')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByLabel(/Tell it like you would tell a friend/)).toHaveValue('Ana Test sorted the budget')
})
