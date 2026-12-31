/// <reference types="node" />
import { expect, test, type Page } from '@playwright/test'
import { preview } from 'vite'
import { emptyData } from '../data/fixtures'
import { makeReal } from './real'

const openSettings = async (page: Page) => {
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
}
const loadSample = async (page: Page) => {
  await page.getByRole('button', { name: 'Load sample people' }).click()
  await expect(page.getByText('60 people, 5 projects')).toBeVisible()
}

test('works with the server stopped after first load, data and font included', async ({ page }) => {
  // Own server, really stopped: offline emulation is unreliable with service workers in WebKit.
  const server = await preview({ preview: { port: 0, host: 'localhost' }, logLevel: 'silent' })
  const url = `http://localhost:${(server.httpServer.address() as { port: number }).port}/network-map/`
  try {
    await page.goto(url)
    await page.evaluate(async () => { await navigator.serviceWorker.ready })
    await openSettings(page)
    await loadSample(page)
  } finally { (server.httpServer as import('node:http').Server).closeAllConnections(); await server.close() }
  await expect(fetch(url)).rejects.toThrow()
  await page.goto(url)
  await expect(page.getByText('60 people saved')).toBeVisible()
  expect(await page.evaluate(async () => (await document.fonts.load('16px Inter')).length)).toBeGreaterThan(0)
  await openSettings(page)
  await expect(page.getByText('60 people, 5 projects')).toBeVisible()
})

test('manifest and its icons', async ({ page, request }) => {
  await page.goto('')
  const url = await page.evaluate(() => document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href)
  const m = await (await request.get(url)).json()
  expect(m).toMatchObject({ name: 'Network Map', display: 'standalone', start_url: '/network-map/', scope: '/network-map/' })
  for (const icon of m.icons) {
    const size = await page.evaluate(async (src) => { const i = new Image(); i.src = src; await i.decode(); return `${i.naturalWidth}x${i.naturalHeight}` }, new URL(icon.src, url).href)
    expect(size).toBe(icon.sizes)
  }
  const touch = await page.evaluate(() => document.querySelector<HTMLLinkElement>('link[rel=apple-touch-icon]')!.href)
  expect((await request.get(touch)).headers()['content-type']).toContain('image/png')
})

test('cancelled restore changes nothing', async ({ page }) => {
  page.on('dialog', (d) => d.dismiss())
  await page.goto('')
  await openSettings(page)
  await loadSample(page)
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: emptyData })) })
  await page.getByRole('button', { name: 'Delete all people and projects' }).click()
  await page.getByRole('button', { name: 'Cancel', exact: true }).click()
  await expect(page.getByText('60 people, 5 projects')).toBeVisible()
})

test('a write that fails halfway keeps the old data and says so', async ({ page }) => {
  page.on('dialog', (d) => d.accept())
  await page.goto('')
  await openSettings(page)
  await loadSample(page)
  await page.evaluate(() => { IDBObjectStore.prototype.add = () => { throw new DOMException('full', 'QuotaExceededError') } })
  const data = { ...emptyData, skills: [{ id: 1, label: 'Baking', taxonomyRef: '', parentId: null }] }
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data })) })
  await expect(page.getByRole('status')).toHaveText('That did not work. Nothing was changed.')
  await page.reload()
  await expect(page.getByText('60 people saved')).toBeVisible()
})

test('says so when the database cannot be opened', async ({ page }) => {
  await page.addInitScript(() => { IDBFactory.prototype.open = () => { throw new DOMException('blocked', 'SecurityError') } })
  await page.goto('')
  await page.waitForTimeout(800)
  await expect(page.getByText('Your map will grow here')).toBeHidden({ timeout: 1000 })
  await expect(page.getByText('cannot open its storage')).toBeVisible()
})

test('says so when settings cannot be saved', async ({ page }) => {
  await page.addInitScript(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError') } })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('')
  await openSettings(page)
  await page.getByLabel('Light or dark').selectOption('dark')
  await expect(page.getByText('could not be saved')).toBeVisible()
  expect(errors).toEqual([])
})

test('sample people never replace data added in another tab without asking', async ({ page, context }) => {
  let asked = false
  page.on('dialog', (d) => { asked = true; d.dismiss() })
  await page.goto('')
  await openSettings(page)
  const other = await context.newPage()
  other.on('dialog', (d) => d.accept())
  await other.goto('')
  await openSettings(other)
  await other.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData, skills: [{ id: 1, label: 'Baking', taxonomyRef: '', parentId: null }] } })) })
  await expect(other.getByText('1 skill.')).toBeVisible()
  const button = page.getByRole('button', { name: 'Load sample people' })
  if (await button.isVisible()) await button.click()
  await page.waitForTimeout(500)
  await other.reload()
  await openSettings(other)
  await expect(other.getByText(/[1-9]\d* skills?\./)).toBeVisible()
  expect(asked || await other.getByText('1 skill.').isVisible()).toBe(true)
})

test('colour is saved for the mode on screen after the device switches', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('')
  await openSettings(page)
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark')
  await page.getByLabel('Work').fill('#ff00aa')
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('network-map-settings')!).colours)
  expect(saved).toEqual({ light: {}, dark: { work: '#ff00aa' } })
})

for (const [width, height] of [[320, 568], [844, 390]]) test(`fits ${width}x${height}, tap areas at least 44 px`, async ({ page }, info) => {
  await page.setViewportSize({ width, height })
  await page.goto('')
  const check = () => page.evaluate(() => {
    const bad: string[] = []
    if (document.documentElement.scrollWidth > innerWidth) bad.push(`page is ${document.documentElement.scrollWidth} wide`)
    for (const e of document.querySelectorAll<HTMLElement>('button, label.file, input:not([type=file])')) {
      if (!e.getClientRects().length) continue // not shown at all (display:none), so not a tap target
      const r = (e.closest('label.tick') ?? e).getBoundingClientRect() // a tick box is tapped anywhere on its label row
      if (r.width < 43.9 || r.height < 43.9) bad.push(`small: ${e.textContent || e.outerHTML.slice(0, 60)} ${r.width}x${r.height}`)
      if (r.left < 0 || r.right > innerWidth + .5) bad.push(`off screen: ${e.textContent}`)
      if (document.querySelector('.home') && (r.top < 0 || r.bottom > innerHeight)) bad.push(`cut off: ${e.textContent}`)
    }
    return bad
  })
  expect(await check()).toEqual([])
  await page.getByRole('button', { name: 'Menu' }).click()
  expect(await check()).toEqual([])
  await page.getByRole('button', { name: 'Settings' }).click()
  expect(await check()).toEqual([])
  await loadSample(page)
  await makeReal(page) // the backup reminder is only for real data
  expect(await check()).toEqual([])
  await page.screenshot({ path: info.outputPath('settings.png'), fullPage: true })
  await page.getByRole('button', { name: 'Map', exact: true }).click()
  await expect(page.getByText('Time for a backup')).toBeVisible()
  await page.waitForTimeout(500)
  await page.screenshot({ path: info.outputPath('reminder.png') })
  expect(await check()).toEqual([])
})

test('dropdowns are at least 44 px high', async ({ page }) => {
  await page.goto('')
  await openSettings(page)
  for (const el of await page.getByRole('combobox').all()) expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(43.9)
})

test('every control has a name', async ({ page }) => {
  await page.goto('')
  await openSettings(page)
  await page.getByText('Advanced: use a Claude API key').click()
  for (const role of ['button', 'combobox', 'textbox'] as const)
    for (const el of await page.getByRole(role).all()) await expect(el).toHaveAccessibleName(/\S/)
  for (const name of ['Work', 'Family', 'Friends', 'Community', 'Other', 'Your Claude API key', 'Restore a backup'])
    await expect(page.getByLabel(name, { exact: true })).toHaveCount(1)
  for (const name of ['Light or dark', 'Claude model']) await expect(page.getByRole('combobox', { name })).toHaveCount(1)
})

test('keyboard only: open settings and reach every control', async ({ page }, info) => {
  test.skip(info.project.name !== 'mac', 'keyboard use is for the MacBook')
  await page.goto('')
  const focused = () => page.evaluate(() => { const e = document.activeElement as HTMLInputElement; return e?.labels?.[0]?.innerText.split('\n')[0] || e?.getAttribute('aria-label') || e?.textContent || e?.tagName })
  const tabTo = async (name: string) => { for (let i = 0; i < 25; i++) { await page.keyboard.press('Tab'); if ((await focused())?.includes(name)) return } throw new Error(`Tab never reached ${name}`) }
  await tabTo('Menu')
  await page.keyboard.press('Enter')
  await tabTo('Settings')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
  for (const name of ['Restore a backup', 'Load sample people', 'Light or dark', 'Work', 'Original colours', 'Advanced']) await tabTo(name)
  await page.keyboard.press('Enter') // opens Advanced
  for (const name of ['Your Claude API key', 'Claude model']) await tabTo(name)
})
