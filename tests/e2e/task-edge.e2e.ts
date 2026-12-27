/// <reference types="node" />
import { expect, test, type Page } from '@playwright/test'
import { preview } from 'vite'
import { emptyData } from '../data/fixtures'

// Made-up people only. Claude is never contacted: every test replaces or blocks it.
type Skill = [string, number?]
type P = { name: string; skills?: Skill[]; [k: string]: unknown }
function dataFor(list: P[], more: Record<string, unknown[]> = {}) {
  const labels = [...new Set(list.flatMap((p) => (p.skills ?? []).map(([l]) => l)))]
  return {
    ...emptyData,
    people: list.map(({ skills: _, ...p }, i) => ({ id: i + 1, circle: '', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...p })),
    skills: labels.map((label, i) => ({ id: i + 1, label, taxonomyRef: '', parentId: null })),
    personSkills: list.flatMap((p, i) => (p.skills ?? []).map(([l, level = 2]) => ({ personId: i + 1, skillId: labels.indexOf(l) + 1, level, example: '', confirmedByUser: true }))).map((x, i) => ({ id: i + 1, ...x })),
    ...more,
  }
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const menu = async (page: Page, name: string) => { await button(page, 'Menu').click(); await button(page, name).click() }
async function start(page: Page, data: Record<string, unknown[]> | null, apiKey = '', url = '') {
  await page.addInitScript((apiKey) => localStorage.setItem('network-map-settings', JSON.stringify({ apiKey, lastBackup: new Date().toISOString() })), apiKey)
  await page.goto(url)
  if (!data) return menu(page, 'Tasks') // an empty map offers only the first-launch choices, so a first task starts from Tasks
  await menu(page, 'Settings')
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click()
}
const question = (page: Page) => page.getByLabel('What do you need help with?')
async function byHand(page: Page, text: string, skills: string[]) {
  await button(page, 'Get help with a task').click()
  await question(page).fill(text)
  await button(page, 'List the skills myself').click()
  for (const [i, s] of skills.entries()) {
    if (i) await button(page, '+ Add a skill').click()
    await page.getByLabel('Skill', { exact: true }).nth(i).fill(s)
  }
}
const see = (page: Page) => button(page, 'See who can help').click()
/** Claude answers when `reply` is called. */
async function heldClaude(page: Page) {
  const waiting: ((skill: string) => Promise<void>)[] = [], cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
  await page.route('https://api.anthropic.com/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    waiting.push((skill) => {
      const events = [
        ['message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }],
        ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }], ['content_block_delta', { index: 0, delta: { type: 'text_delta', text: JSON.stringify({ kind: 'support', skills: [{ label: skill, similar: [] }] }) } }], ['content_block_stop', { index: 0 }],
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
  for (const e of document.querySelectorAll<HTMLElement>('button, select, textarea, label.box, input:not([type=file],[type=checkbox])')) {
    const r = e.getBoundingClientRect(), what = `${e.getAttribute('aria-label') || e.textContent || e.tagName}`.slice(0, 40)
    if (r.width < 43.9 || r.height < 43.9) bad.push(`small: ${what} ${r.width}x${r.height}`)
    if (r.left < 0 || r.right > innerWidth + .5) bad.push(`off screen: ${what}`)
    if (e.scrollWidth > e.clientWidth + 1 && e.tagName === 'BUTTON') bad.push(`text cut: ${what}`)
  }
  return bad
})
const named = async (page: Page) => { for (const role of ['button', 'combobox', 'textbox', 'checkbox'] as const) for (const el of await page.getByRole(role).all()) await expect(el).toHaveAccessibleName(/\S/) }

test.describe('without the service worker', () => {
  test.use({ serviceWorkers: 'block' })

  test('nobody in the app: ask, add the first person, find them', async ({ page }) => {
    await start(page, null)
    await byHand(page, 'Fix the shed', ['Carpentry'])
    await see(page)
    await page.getByRole('button', { name: 'See the full list' }).click() // the task opens on the map first
    await expect(page.getByText('Nobody on your map has this skill yet')).toBeVisible()
    await expect(page.getByText('They may know someone')).toHaveCount(0)
    await button(page, 'Yes, add them').click()
    await button(page, 'Cancel').click()
    await expect(page.getByRole('heading', { name: 'Task', exact: true })).toBeVisible()
    await button(page, 'Yes, add them').click()
    await page.getByLabel('Name', { exact: true }).fill('Ivo Test')
    await button(page, 'Save').click()
    await expect(page.getByRole('region', { name: 'Carpentry' }).getByRole('listitem')).toContainText(['Ivo Test'])
    // Then People: the way back and a new person no longer belong to the task.
    await button(page, 'Tasks').click(); await button(page, 'Map').click(); await menu(page, 'People')
    await button(page, 'Add a person').click()
    await expect(page.getByLabel('Skill', { exact: true })).toHaveCount(0)
    await button(page, 'Cancel').click()
    await expect(page.getByRole('heading', { name: 'People' })).toBeVisible()
  })

  test('a person opened from a task: friends, delete, then back on the task without them', async ({ page }) => {
    await start(page, dataFor([{ name: 'Ada Test', skills: [['Baking', 4]] }, { name: 'Bea Test', skills: [['Baking']] }], { connections: [{ id: 1, personA: 1, personB: 2 }] }))
    await byHand(page, 'A cake', ['BAKING'])
    await see(page)
    await page.getByRole('button', { name: 'See the full list' }).click() // the task opens on the map first
    await button(page, /Bea Test/).click()
    await button(page, 'Ada Test').click()
    await expect(page.getByRole('heading', { name: 'Ada Test' })).toBeVisible()
    await page.getByText(/^More about /).click(); await button(page, 'Edit').click()
    page.once('dialog', (d) => d.accept())
    await button(page, 'Delete this person').click()
    await expect(page.getByText('Person deleted.')).toBeVisible()
    await expect(page.getByRole('region', { name: 'Baking' }).getByRole('listitem')).toHaveCount(1)
  })

  test('task and person deleted in another tab', async ({ page, context }) => {
    await start(page, dataFor([{ name: 'Ada Test', skills: [['Baking']] }]))
    await byHand(page, 'A cake', ['Baking'])
    await see(page)
    await page.getByRole('button', { name: 'See the full list' }).click() // the task opens on the map first
    await expect(button(page, /Ada Test/)).toBeVisible()
    const other = await context.newPage()
    other.on('dialog', (d) => d.accept())
    await other.goto(''); await menu(other, 'People'); await button(other, /Ada Test/).click(); await other.getByText(/^More about /).click(); await button(other, 'Edit').click()
    await button(other, 'Delete this person').click()
    await expect(other.getByText('Person deleted.')).toBeVisible()
    await button(page, /Ada Test/).click()
    await expect(page.getByText('This person is no longer in the app')).toBeVisible()
    await button(page, 'Task').click()
    await expect(page.getByText('Nobody on your map has this skill yet')).toBeVisible()
    await button(other, 'Map').click(); await menu(other, 'Tasks'); await button(other, /A cake/).click(); await button(other, 'Delete this task').click()
    await expect(other.getByText('Task deleted.')).toBeVisible()
    await button(page, 'Mark as done').click()
    await expect(page.getByText('This task is no longer in the app')).toBeVisible()
    await button(page, 'Tasks').click()
    await expect(page.getByText('Here you keep the things you asked for help with')).toBeVisible()
  })

  test('leaving and going back ask first; a failed save keeps everything; a double tap saves once', async ({ page }) => {
    await start(page, null)
    await byHand(page, 'A cake', ['Baking', 'Icing'])
    const asked: string[] = []
    page.on('dialog', (d) => { asked.push(d.message()); d.dismiss() })
    await button(page, 'Tasks').click()
    await button(page, 'Back to the text').click()
    expect(asked).toHaveLength(2)
    await page.evaluate(() => { const real = IDBObjectStore.prototype.add; IDBObjectStore.prototype.add = function (...a) { if (this.name === 'tasks') throw new DOMException('full', 'QuotaExceededError'); return real.apply(this, a) }; (window as any).fix = () => { IDBObjectStore.prototype.add = real } })
    await see(page)
    await expect(page.getByRole('alert')).toHaveText('That did not work. Nothing was changed.')
    await expect(page.getByLabel('Your task')).toHaveValue('A cake')
    await expect(page.getByLabel('Skill', { exact: true }).nth(1)).toHaveValue('Icing')
    await page.evaluate(() => (window as any).fix())
    await button(page, 'See who can help').dblclick()
    await page.getByRole('button', { name: 'See the full list' }).click()
    await expect(page.getByRole('heading', { name: 'Icing', exact: true })).toBeVisible()
    await button(page, 'Tasks').click()
    await expect(page.getByRole('listitem')).toHaveCount(1)
    expect(asked).toHaveLength(2)
  })

  test('back to the text keeps the text', async ({ page }) => {
    await start(page, null)
    await byHand(page, 'A cake', ['Baking'])
    await page.getByLabel('Your task').fill('A big cake')
    page.once('dialog', (d) => d.accept())
    await button(page, 'Back to the text').click()
    await expect(question(page)).toHaveValue('A big cake')
  })

  test('a change of kind that cannot be saved is undone on screen', async ({ page }) => {
    await start(page, null)
    await byHand(page, 'A cake', ['Baking'])
    await see(page)
    await page.getByRole('button', { name: 'See the full list' }).click() // the task opens on the map first
    await expect(page.getByRole('heading', { name: 'Baking', exact: true })).toBeVisible()
    await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError') } })
    page.once('dialog', (d) => d.accept())
    await page.getByLabel('What kind of help is it?').selectOption('support')
    await expect(page.getByLabel('What kind of help is it?')).toHaveValue('practical')
    await expect(page.getByText('People with the most experience come first.')).toBeVisible()
  })

  test('Stop, then a late answer, then a new one: only the new one counts', async ({ page }) => {
    const waiting = await heldClaude(page)
    await start(page, null, 'test-key')
    await button(page, 'Get help with a task').click()
    await question(page).fill('A cake')
    await button(page, 'Find who can help').click()
    await expect.poll(() => waiting.length).toBe(1)
    await button(page, 'Stop').click()
    await expect(question(page)).toBeEnabled()
    await question(page).fill('A boat')
    await button(page, 'Find who can help').click()
    await expect.poll(() => waiting.length).toBe(2)
    await waiting[0]('Old answer')
    await page.waitForTimeout(300)
    await expect(button(page, 'Stop')).toBeVisible()
    await waiting[1]('Boat building')
    await expect(page.getByLabel('Skill', { exact: true })).toHaveValue('Boat building')
    await expect(page.getByLabel('Your task')).toHaveValue('A boat')
  })

  test('leaving while Claude reads: the late answer changes nothing', async ({ page }) => {
    const waiting = await heldClaude(page)
    await start(page, null, 'test-key')
    await button(page, 'Get help with a task').click()
    await question(page).fill('A cake')
    await button(page, 'Find who can help').click()
    await expect.poll(() => waiting.length).toBe(1)
    page.once('dialog', (d) => d.accept())
    await button(page, 'Tasks').click()
    await waiting[0]('Baking')
    await page.waitForTimeout(300)
    await expect(button(page, 'Get help with a task')).toBeVisible()
  })

  test('ten skills and very long texts fit 320 px, with names and 44 px tap areas', async ({ page }, info) => {
    await page.setViewportSize({ width: 320, height: 568 })
    const long = 'Averylongskillnamewithoutanyspaces'.repeat(5)
    await start(page, dataFor(Array.from({ length: 7 }, (_, i) => ({ name: `Test${i} ${'Longname'.repeat(12)}`, skills: [[long]] as Skill[], lastContact: i > 4 ? '2020-01-01' : '' }))))
    await button(page, 'Get help with a task').click()
    expect(await layoutProblems(page)).toEqual([]); await named(page)
    await button(page, 'Map').click()
    await byHand(page, `${'word '.repeat(600)}${'x'.repeat(2000)}`, [long, ...Array.from({ length: 9 }, (_, i) => `Skill number ${i}`)])
    expect(await layoutProblems(page)).toEqual([]); await named(page)
    await see(page)
    await page.getByRole('button', { name: 'See the full list' }).click() // the task opens on the map first
    await expect(page.getByRole('region')).toHaveCount(10)
    await button(page, 'Show 3 more').click()
    await expect(page.getByRole('region').first().getByRole('listitem')).toHaveCount(7)
    expect(await layoutProblems(page)).toEqual([]); await named(page)
    await page.screenshot({ path: info.outputPath('long.png') })
    await button(page, 'Tasks').click()
    await expect(page.getByRole('listitem')).toHaveCount(1)
    expect(await layoutProblems(page)).toEqual([])
    await page.screenshot({ path: info.outputPath('list.png') })
  })

  test('keyboard only', async ({ page }, info) => {
    test.skip(info.project.name !== 'mac', 'keyboard use is for the MacBook')
    await start(page, dataFor([{ name: 'Ada Test', skills: [['Baking']] }]))
    const tabTo = async (name: RegExp) => {
      for (let i = 0; i < 25; i++) {
        await page.keyboard.press('Tab')
        if (name.test(await page.evaluate(() => { const e = document.activeElement as HTMLInputElement; if (e === document.body) return ''; return e?.getAttribute('aria-label') || e?.labels?.[0]?.innerText || e?.textContent || '' }))) return
      }
      throw new Error(`Tab never reached ${name}`)
    }
    await tabTo(/^Get help/); await page.keyboard.press('Enter')
    await tabTo(/^What do you need/); await page.keyboard.type('A cake')
    await tabTo(/^List the skills/); await page.keyboard.press('Enter')
    await tabTo(/^Skill$/); await page.keyboard.type('baking')
    await tabTo(/^See who/); await page.keyboard.press('Enter')
    await expect(page.getByText('Ada Test').first()).toBeVisible() // under load the list can come after 25 Tabs
    await tabTo(/Ada Test/); await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Ada Test' })).toBeVisible()
  })

  test('a new task opened from Tasks goes back to Tasks', async ({ page }) => {
    await start(page, null) // opens Tasks
    await button(page, 'Get help with a task').click()
    await expect(question(page)).toBeVisible()
    await expect(button(page, 'Tasks')).toBeVisible({ timeout: 1000 })
  })
  test('knowing someone is no reason to be listed as "may know someone"', async ({ page }) => {
    await start(page, dataFor([{ name: 'Ada Test' }, { name: 'Bea Test' }], { connections: [{ id: 1, personA: 1, personB: 2 }] }))
    await byHand(page, 'A cake', ['Baking'])
    await see(page)
    await page.getByRole('button', { name: 'See the full list' }).click() // the task opens on the map first
    await expect(page.getByText('Nobody on your map has anything recorded that links them to this')).toBeVisible()
    await expect(page.getByText('They may know someone')).toHaveCount(0)
  })
})

test('offline after the first load: a task by hand works, Claude says it cannot be reached', async ({ page }) => {
  // A blocked fetch, so nothing can reach the real Claude.
  await page.addInitScript(() => { const real = window.fetch; window.fetch = (input, init) => String(input instanceof Request ? input.url : input).includes('anthropic') ? Promise.reject(new TypeError('offline')) : real(input, init) })
  const server = await preview({ preview: { port: 0, host: 'localhost' }, logLevel: 'silent' })
  const url = `http://localhost:${(server.httpServer.address() as { port: number }).port}/network-map/`
  try {
    await start(page, dataFor([{ name: 'Ada Test', skills: [['Baking']] }]), 'test-key', url)
    await page.evaluate(async () => { await navigator.serviceWorker.ready })
  } finally { (server.httpServer as import('node:http').Server).closeAllConnections(); await server.close() }
  await page.goto(url)
  await button(page, 'Get help with a task').click()
  await question(page).fill('A cake')
  await button(page, 'Find who can help').click()
  await expect(page.getByText('Claude could not be reached')).toBeVisible({ timeout: 15_000 })
  await expect(question(page)).toHaveValue('A cake')
  await button(page, 'List the skills myself').click()
  await page.getByLabel('Skill', { exact: true }).fill('baking')
  await see(page)
  await page.getByRole('button', { name: 'See the full list' }).click() // the task opens on the map first
  await expect(button(page, /Ada Test/)).toBeVisible()
})
