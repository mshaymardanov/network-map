import { expect, test, type Page } from '@playwright/test'
import { emptyData } from '../data/fixtures'

test.use({ serviceWorkers: 'block' })

// Made-up people. Claude is never contacted: its answer is written here.
const people = [['Maya Snow', '2026-12-01', 'strong'], ['Olga Test', '2020-01-01', 'weak']].map(([name, lastContact, tie], i) => ({ id: i + 1, name, circle: 'Choir', relationshipType: 'work', contactFrequency: 'rarely', lastContact, tie, contacts: [{ kind: 'phone', value: '+358 40 000 0000' }], supportTypes: [], careerResources: [], notes: 'secret note', visibility: 'private' }))
const data = {
  ...emptyData, people,
  projects: [{ id: 1, name: 'Spring fair', description: '', start: '2026-03-01', end: '', source: 'typed', rawText: '', visibility: 'private' }],
  projectMembers: [{ id: 1, projectId: 1, personId: 1, role: '', skillIds: [1], example: '', confirmedByUser: true }],
  skills: [{ id: 1, label: 'Budgeting', taxonomyRef: '', parentId: null }],
  personSkills: [1, 2].map((id) => ({ id, personId: id, skillId: 1, level: 3, example: '', confirmedByUser: true })),
  tasks: [{ id: 1, description: 'Plan a summer camp', date: '2026-12-01', status: 'open', kind: 'practical', skillIds: [1], similar: [] }],
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const message = (page: Page) => page.getByLabel('Your message')
async function start(page: Page, more: Record<string, unknown[]> = {}, apiKey = '') {
  await page.addInitScript((apiKey) => localStorage.setItem('network-map-settings', JSON.stringify({ apiKey, lastBackup: '2099-01-01T00:00:00Z' })), apiKey)
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...data, ...more } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click()
}
async function openTask(page: Page) { await button(page, 'Menu').click(); await button(page, 'Tasks').click(); await button(page, /Plan a summer camp/).click() }

test('ask without a key, copy it, and a week later the app checks back', async ({ page }, info) => {
  // Browsers differ in what a test may copy, so what the app copies is caught here.
  await page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (s: string) => { (window as unknown as { copied: string }).copied = s } } }) })
  await start(page)
  await openTask(page)
  await button(page, 'Ask Maya').click()
  await expect(message(page)).toHaveValue(/^Hi Maya,\n\nI am working on this: Plan a summer camp\.\n\nI thought of you because of Spring fair, and because you are good at Budgeting\. Could I ask for your advice on Budgeting\? 15 minutes is plenty\.\n\n.*Or do you know someone who could help\?$/)
  expect(await message(page).evaluate((a) => a.scrollHeight <= a.clientHeight + 1)).toBe(true) // the whole draft shows, no scrolling inside the box
  await expect(page.getByText('start small')).toBeVisible()
  await expect(page.getByText('People say yes more often than we expect.')).toBeVisible()
  await expect(button(page, 'Shorter')).toHaveCount(0)
  await page.getByLabel('How much to ask for').selectOption('small')
  await expect(message(page)).toHaveValue(/about an hour/)
  await message(page).fill('Hi Maya, my own words')
  page.once('dialog', (d) => d.dismiss())
  await page.getByLabel('How much to ask for').selectOption('big')
  await expect(page.getByLabel('How much to ask for')).toHaveValue('small')
  await expect(message(page)).toHaveValue('Hi Maya, my own words')
  await page.screenshot({ path: info.outputPath('ask.png'), fullPage: true })
  await button(page, 'Copy message').click()
  await expect(page.getByText('Copied. Now paste it')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toBe('Hi Maya, my own words')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  await button(page, 'Task').click() // nothing unsaved, so no question
  const asked = page.getByRole('group', { name: 'Maya Snow: Budgeting' })
  await expect(asked.getByRole('button', { name: 'No answer' })).toHaveCount(0) // too early to say
  await button(page, /^See your message/).click()
  await expect(message(page)).toHaveValue('Hi Maya, my own words')

  await page.clock.setFixedTime(Date.now() + 8 * 24 * 3600 * 1000)
  await page.goto('')
  await expect(page.getByText('Did you hear from Maya Snow?')).toBeVisible()
  await page.screenshot({ path: info.outputPath('due.png') })
  await button(page, 'Say how it went').click()
  await expect(asked.getByRole('button', { name: 'No answer' })).toBeVisible()
  await asked.getByRole('button', { name: 'They helped' }).click()
  await asked.getByLabel('I have thanked them').check()
  await asked.getByLabel(/How good are they/).selectOption('Expert')
  await page.screenshot({ path: info.outputPath('check.png'), fullPage: true })
  await expect(page.getByRole('region', { name: 'Budgeting', exact: true }).getByRole('listitem').first()).toContainText('Expert')
  await page.reload()
  await expect(button(page, 'Get help with a task')).toBeVisible() // no reminder any more
  await openTask(page)
  await expect(asked.getByLabel('I have thanked them')).toBeChecked()
})

test('Claude changes the tone without seeing the name; undo brings the old text back', async ({ page }) => {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, sent: string[] = []
  await page.route('https://api.anthropic.com/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    sent.push(route.request().postData() ?? '')
    const events = [
      ['message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }],
      ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }], ['content_block_delta', { index: 0, delta: { type: 'text_delta', text: JSON.stringify({ message: 'Hey [mark 1], quick one!' }) } }], ['content_block_stop', { index: 0 }],
      ['message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 2 } }], ['message_stop', {}],
    ].map(([type, d]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...(d as object) })}\n\n`).join('')
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: events })
  })
  const done = (id: number) => ({ id, taskId: 1, personId: 1, skillId: 1, size: 'advice', message: 'x', dateSent: '2026-01-01', outcome: 'helped', thanked: true, contactBefore: null, referralPersonId: null })
  await start(page, { asks: [1, 2, 3].map(done) }, 'test-key')
  await openTask(page)
  await button(page, 'Show 1 more').click()
  await button(page, 'Ask Olga').click()
  await expect(message(page)).toHaveValue(/It has been a while[\s\S]*about an hour/) // three good experiences: a bigger first suggestion
  await expect(page.getByText('sent to Claude (Anthropic)')).toBeVisible()
  expect(sent).toEqual([])
  const before = await message(page).inputValue()
  await button(page, 'Shorter').click()
  await expect(message(page)).toHaveValue('Hey Olga, quick one!')
  expect(sent).toHaveLength(1)
  expect(sent[0]).toContain('summer camp')
  expect(sent[0]).not.toMatch(/Olga|Maya|Choir|secret note|358/)
  await button(page, 'Undo').click()
  await expect(message(page)).toHaveValue(before)
})
