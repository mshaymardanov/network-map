import { expect, test, type Page } from '@playwright/test'
import { preview } from 'vite'
import { emptyData } from '../data/fixtures'

// Made-up people only. Claude is never contacted: every test replaces or blocks it.
const person = (id: number, name: string, more = {}) => ({ id, name, circle: '', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more })
const ask = (id: number, personId: number, more = {}) => ({ id, taskId: 1, personId, skillId: 1, size: 'advice', message: `Message ${id}`, dateSent: '2026-01-01', outcome: null, thanked: false, contactBefore: null, referralPersonId: null, ...more })
function dataFor(names: string[], more: Record<string, unknown[]> = {}, skills = ['Baking']) {
  return {
    ...emptyData, people: names.map((n, i) => person(i + 1, n)),
    skills: skills.map((label, i) => ({ id: i + 1, label, taxonomyRef: '', parentId: null })),
    personSkills: names.flatMap((_, p) => skills.map((_, s) => ({ personId: p + 1, skillId: s + 1, level: 3, example: '', confirmedByUser: true }))).map((x, i) => ({ id: i + 1, ...x })),
    tasks: [{ id: 1, description: 'A cake', date: '2026-01-01', status: 'open', kind: 'practical', skillIds: skills.map((_, i) => i + 1), similar: [] }],
    ...more,
  }
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const message = (page: Page) => page.getByLabel('Your message')
const size = (page: Page) => page.getByLabel('How much to ask for')
const menu = async (page: Page, name: string) => { await button(page, 'Menu').click(); await button(page, name).click() }
async function start(page: Page, data: Record<string, unknown[]>, { apiKey = '', url = '', lastBackup = '2099-01-01T00:00:00Z' } = {}) {
  await page.addInitScript((s) => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify(s)) }, { apiKey, lastBackup })
  await page.goto(url)
  await menu(page, 'Settings')
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click()
}
const openTask = async (page: Page) => { await menu(page, 'Tasks'); await button(page, /A cake/).click() }
const openAsk = async (page: Page) => { await openTask(page); await button(page, 'Ask Ada').click(); await expect(message(page)).toHaveValue(/^Hi Ada,/) }
/** Claude answers when `reply` is called. */
async function heldClaude(page: Page) {
  const waiting: ((text: string) => Promise<void>)[] = [], cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
  await page.route('https://api.anthropic.com/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    waiting.push((text) => {
      const events = [
        ['message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }],
        ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }], ['content_block_delta', { index: 0, delta: { type: 'text_delta', text: JSON.stringify({ message: text }) } }], ['content_block_stop', { index: 0 }],
        ['message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 2 } }], ['message_stop', {}],
      ].map(([type, d]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...(d as object) })}\n\n`).join('')
      return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: events }).catch(() => {}) // the app may have stopped listening
    })
  })
  return waiting
}
const layoutProblems = (page: Page) => page.evaluate(() => {
  const bad: string[] = []
  if (document.documentElement.scrollWidth > innerWidth) bad.push(`page is ${document.documentElement.scrollWidth} wide`)
  for (const e of document.querySelectorAll<HTMLElement>('button, select, textarea, label.tick, .sheet, .sheet h2, .chips li')) {
    if (!e.getClientRects().length) continue // not shown at all (display:none), so not a tap target
    const r = e.getBoundingClientRect(), what = `${e.getAttribute('aria-label') || e.textContent || e.tagName}`.slice(0, 40)
    if (e.matches('button, select, textarea, label') && (r.width < 43.9 || r.height < 43.9)) bad.push(`small: ${what} ${r.width}x${r.height}`)
    if (r.left < 0 || r.right > innerWidth + .5) bad.push(`off screen: ${what}`)
    if (e.scrollWidth > e.clientWidth + 1 && e.tagName !== 'SELECT') bad.push(`text cut: ${what}`)
  }
  return bad
})
const named = async (page: Page) => { for (const role of ['button', 'combobox', 'textbox', 'checkbox'] as const) for (const el of await page.getByRole(role).all()) await expect(el).toHaveAccessibleName(/\S/) }

test.describe('without the service worker', () => {
  test.use({ serviceWorkers: 'block' })

  for (const how of ['missing', 'refuses'] as const) test(`copying when the clipboard ${how}`, async ({ page }) => {
    await page.addInitScript((how) => {
      Object.defineProperty(navigator, 'clipboard', { value: how === 'missing' ? undefined : { writeText: () => Promise.reject(new DOMException('no', 'NotAllowedError')) } })
      document.execCommand = (c: string) => { const a = document.activeElement as HTMLTextAreaElement; (window as any).copied = `${c}:${a.value?.slice(a.selectionStart, a.selectionEnd)}`; return !(window as any).refuse }
    }, how)
    await start(page, dataFor(['Ada Test']))
    await openAsk(page)
    await message(page).fill('My own words')
    await button(page, 'Copy message').click()
    await expect(page.getByText('Copied. Now paste it')).toBeVisible()
    expect(await page.evaluate(() => (window as any).copied)).toBe('copy:My own words')
    await page.evaluate(() => { (window as any).refuse = true })
    await button(page, 'Copy message').click()
    await expect(page.getByText('The browser did not allow copying')).toBeVisible()
  })

  test('leaving asks first; a double tap logs once; a failed save keeps the words', async ({ page }) => {
    await start(page, dataFor(['Ada Test']))
    await openAsk(page)
    await message(page).fill('My own words')
    const asked: string[] = []
    page.on('dialog', (d) => { asked.push(d.message()); d.dismiss() })
    await button(page, 'Task').click(); await button(page, 'Open Settings').or(button(page, /settings/i)).first().click()
    expect(asked).toHaveLength(2)
    await expect(message(page)).toHaveValue('My own words')
    await page.evaluate(() => { const real = IDBObjectStore.prototype.add; IDBObjectStore.prototype.add = function (...a) { if (this.name === 'asks') throw new DOMException('full', 'QuotaExceededError'); return real.apply(this, a) }; (window as any).fix = () => { IDBObjectStore.prototype.add = real } })
    await button(page, 'Copy message').click()
    await expect(page.getByRole('alert').last()).toHaveText(/\S/) // the page's own alert; the AI chat panel has one too
    await expect(message(page)).toHaveValue('My own words')
    await button(page, 'Task').click()
    expect(asked).toHaveLength(3)
    await page.evaluate(() => (window as any).fix())
    await button(page, 'Copy message').dblclick()
    await expect(page.getByText('The app will ask how it went')).toBeVisible()
    await button(page, 'Task').click()
    await expect(page.getByRole('region', { name: 'People you asked' }).getByRole('group', { name: /: / })).toHaveCount(1)
    expect(asked).toHaveLength(3)
  })

  test('Stop, a late answer, a new one, then leaving while Claude writes', async ({ page }) => {
    const waiting = await heldClaude(page)
    await start(page, dataFor(['Ada Test']), { apiKey: 'test-key' })
    await openAsk(page)
    const draft = await message(page).inputValue()
    await button(page, 'Shorter').click()
    await expect.poll(() => waiting.length).toBe(1)
    await button(page, 'Stop').click()
    await expect(message(page)).toBeEnabled()
    await button(page, 'Friendlier').click()
    await expect.poll(() => waiting.length).toBe(2)
    await waiting[0]('Old answer'); await page.waitForTimeout(200)
    await expect(message(page)).toHaveValue(draft)
    await waiting[1]('New answer')
    await expect(message(page)).toHaveValue('New answer')
    await button(page, 'Undo').click()
    await expect(message(page)).toHaveValue(draft)
    await button(page, 'Shorter').click()
    await expect.poll(() => waiting.length).toBe(3)
    await button(page, 'Task').click()
    await waiting[2]('Late'); await page.waitForTimeout(200)
    await button(page, 'Ask Ada').click()
    await expect(message(page)).toHaveValue(draft)
  })

  test('Undo does not silently drop words typed after the rewrite', async ({ page }) => {
    const waiting = await heldClaude(page)
    await start(page, dataFor(['Ada Test']), { apiKey: 'test-key' })
    await openAsk(page)
    await button(page, 'Shorter').click()
    await expect.poll(() => waiting.length).toBe(1)
    await waiting[0]('Short one')
    await expect(message(page)).toHaveValue('Short one')
    await message(page).fill('Short one, and a long new part')
    let asked = 0
    page.on('dialog', (d) => { asked++; d.dismiss() })
    const undo = button(page, 'Undo')
    if (await undo.count()) await undo.click()
    expect(asked || (await message(page).inputValue()) === 'Short one, and a long new part').toBeTruthy()
  })

  test('a reopened message shows the size it was written for', async ({ page }) => {
    await start(page, dataFor(['Ada Test']))
    await openAsk(page)
    await size(page).selectOption('big')
    await button(page, 'Copy message').click()
    await expect(page.getByText('The app will ask how it went')).toBeVisible()
    await button(page, 'Task').click(); await button(page, /^See your message/).click()
    await expect(message(page)).toHaveValue(/half a day/)
    await expect(page.getByText('About 15 minutes')).toHaveCount(0, { timeout: 1000 })
  })

  test('someone who is learning is not told they are good at it', async ({ page }) => {
    await start(page, dataFor(['Ada Test'], { personSkills: [{ id: 1, personId: 1, skillId: 1, level: 1, example: '', confirmedByUser: true }] }))
    await openAsk(page)
    await expect(page.getByText('Baking: learning.')).toBeVisible()
    expect(await message(page).inputValue()).not.toContain('you are good at')
  })

  test('task or person deleted in another tab', async ({ page, context }) => {
    await start(page, dataFor(['Ada Test', 'Bea Test']))
    await openAsk(page)
    await message(page).fill('My own words')
    const other = await context.newPage()
    other.on('dialog', (d) => d.accept())
    await other.goto(''); await menu(other, 'People'); await button(other, /Ada Test/).click(); await other.getByText(/^More about /).click(); await button(other, 'Edit').click(); await button(other, 'Delete this person').click()
    await expect(other.getByText('Person deleted.')).toBeVisible()
    await button(page, 'Copy message').click()
    await expect(page.getByRole('alert').last()).toHaveText(/\S/) // the page's own alert; the AI chat panel has one too
    await expect(message(page)).toHaveValue('My own words')
    page.once('dialog', (d) => d.accept())
    await button(page, 'Task').click()
    await expect(button(page, 'Ask Bea')).toBeVisible()
    await button(other, 'Map').click(); await openTask(other); await button(other, 'Delete this task').click()
    await expect(other.getByText('Task deleted.')).toBeVisible()
    await button(page, 'Ask Bea').click()
    await expect(page.getByText('This person or task is no longer in the app')).toBeVisible()
    await button(page, 'Task').click()
    await expect(page.getByText('This task is no longer in the app')).toBeVisible()
  })

  test('backup reminder first, then the check-backs one by one, and ways back', async ({ page }) => {
    await start(page, dataFor(['Ada Test', 'Bea Test'], { asks: [ask(1, 1, { dateSent: '2026-01-02' }), ask(2, 2)] }), { lastBackup: '2020-01-01T00:00:00Z' })
    await page.goto('')
    await expect(page.getByText('Did you hear from')).toHaveCount(0)
    await button(page, 'Later').click()
    await expect(page.getByText('Did you hear from Bea Test?')).toBeVisible()
    await button(page, 'Say how it went').click()
    await page.getByRole('group', { name: 'Bea Test: Baking' }).getByRole('button', { name: 'They said no' }).click()
    await expect(page.getByText('It says something about their time')).toBeVisible()
    await button(page, 'Tasks').click(); await button(page, 'Map').click()
    await expect(page.getByText('Did you hear from Ada Test?')).toBeVisible()
    await button(page, 'Later').click()
    await expect(button(page, 'Get help with a task')).toBeVisible()
  })

  test('asking again after an answer; two skills for one person', async ({ page }) => {
    await start(page, dataFor(['Ada Test'], { asks: [ask(1, 1, { outcome: 'declined' })] }, ['Baking', 'Icing']))
    await openTask(page)
    await page.getByRole('region', { name: 'Baking', exact: true }).getByRole('button', { name: 'Ask Ada' }).click()
    await expect(message(page)).toHaveValue(/^Hi Ada,/)
    await button(page, 'Copy message').click()
    await expect(page.getByText('The app will ask how it went')).toBeVisible()
    await button(page, 'Task').click()
    await expect(page.getByRole('group', { name: 'Ada Test: Baking' })).toHaveCount(2)
    await expect(page.getByRole('region', { name: 'Icing', exact: true }).getByRole('button', { name: 'Ask Ada' })).toBeVisible()
  })

  test('320 px: ordinary names, tap areas and names for screen readers', async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await start(page, dataFor(['Ada Test'], { asks: [ask(1, 1), ask(2, 1, { outcome: 'helped' })] }), { apiKey: 'test-key' })
    expect(await layoutProblems(page)).toEqual([]); await named(page)
    await button(page, 'Say how it went').click()
    await expect(page.getByLabel('I have thanked them')).toBeVisible()
    expect(await layoutProblems(page)).toEqual([]); await named(page)
    await button(page, /^See your message/).click()
    await message(page).fill('longword'.repeat(300))
    expect(await layoutProblems(page)).toEqual([]); await named(page)
    await page.screenshot({ path: info.outputPath('ask320.png'), fullPage: true })
  })

  const long = `${'Longname'.repeat(8)} Test`
  test('320 px: a long name on the check-back card', async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await start(page, dataFor([long], { asks: [ask(1, 1)] }))
    await expect(page.getByText(/Did you hear from/)).toBeVisible()
    await page.screenshot({ path: info.outputPath('due320.png') })
    expect((await layoutProblems(page)).filter((s) => s.includes('Did you'))).toEqual([])
  })
  test('320 px: a long first name on the Ask button', async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 568 })
    await start(page, dataFor([long]))
    await openTask(page)
    await expect(button(page, /^Ask /)).toBeVisible()
    await page.screenshot({ path: info.outputPath('askbutton320.png'), fullPage: true })
    expect(await layoutProblems(page)).toEqual([])
  })

  test('keyboard only: ask, copy, answer', async ({ page }, info) => {
    test.skip(info.project.name !== 'mac', 'keyboard use is for the MacBook')
    await start(page, dataFor(['Ada Test'], { asks: [ask(1, 1)] }))
    const tabTo = async (name: RegExp) => {
      for (let i = 0; i < 25; i++) {
        await page.keyboard.press('Tab')
        if (name.test(await page.evaluate(() => { const e = document.activeElement as HTMLInputElement; if (e === document.body) return ''; return e?.getAttribute('aria-label') || e?.labels?.[0]?.innerText || e?.textContent || '' }))) return
      }
      throw new Error(`Tab never reached ${name}`)
    }
    await expect(button(page, 'Say how it went')).toBeVisible()
    await tabTo(/^Say how/); await page.keyboard.press('Enter')
    await tabTo(/^They helped/); await page.keyboard.press('Enter')
    await expect(page.getByText('How nice!')).toBeVisible()
    await tabTo(/^I have thanked/); await page.keyboard.press('Space')
    await expect(page.getByLabel('I have thanked them')).toBeChecked()
    await tabTo(/^Ask Ada/); await page.keyboard.press('Enter')
    await expect(message(page)).toBeVisible()
    await tabTo(/^Your message/); await page.keyboard.type('Oh. ')
    await tabTo(/^Copy message/); await page.keyboard.press('Enter')
    await expect(page.getByText('The app will ask how it went')).toBeVisible()
  })
})

test('offline after the first load: ask and copy work, Claude says it cannot be reached', async ({ page }) => {
  // Its own server has another address, so the "hints off" from playwright.config.ts does not reach it.
  await page.addInitScript(() => { if (!localStorage.getItem('network-map-guide')) localStorage.setItem('network-map-guide', JSON.stringify({ hintsOff: true, checklistClosed: true })) })
  // A blocked fetch, so nothing can reach the real Claude.
  await page.addInitScript(() => { const real = window.fetch; window.fetch = (input, init) => String(input instanceof Request ? input.url : input).includes('anthropic') ? Promise.reject(new TypeError('offline')) : real(input, init) })
  const server = await preview({ preview: { port: 0, host: 'localhost' }, logLevel: 'silent' })
  const url = `http://localhost:${(server.httpServer.address() as { port: number }).port}/network-map/`
  try {
    await start(page, dataFor(['Ada Test']), { apiKey: 'test-key', url })
    await page.evaluate(async () => { await navigator.serviceWorker.ready })
  } finally { (server.httpServer as import('node:http').Server).closeAllConnections(); await server.close() }
  await page.goto(url)
  await openAsk(page)
  const draft = await message(page).inputValue()
  await button(page, 'Shorter').click()
  await expect(page.getByText('Claude could not be reached')).toBeVisible({ timeout: 15_000 })
  await expect(message(page)).toHaveValue(draft)
  await button(page, 'Copy message').click()
  await expect(page.getByText('The app will ask how it went')).toBeVisible()
  await button(page, 'Task').click()
  await expect(button(page, /^See your message/)).toBeVisible()
})
