/// <reference types="node" />
import { expect, test, type Page } from '@playwright/test'
import { openPeople } from './open-people'

test.use({ serviceWorkers: 'block' }) // so the pretend Claude below also works in WebKit

const answer = {
  projects: [{
    name: 'Spring open day', description: 'An open day for 80 guests.', start: '2026-03-01', end: '2026-05-31',
    people: [
      { name: 'Ana Test', organisation: 'Old office', relationship: 'work', role: 'Sorted the budget', example: 'Kept costs down', skills: [{ label: 'Budgeting', level: 3, example: 'Sorted the budget' }, { label: 'Juggling', level: 1, example: '' }], contacts: [] },
      { name: 'Marco Test', organisation: 'Old office', relationship: 'friends', role: 'Built the booking page', example: '', skills: [{ label: 'Web development', level: 2, example: '' }], contacts: [] },
      { name: 'Wrong Person', organisation: '', relationship: 'work', role: '', example: '', skills: [], contacts: [] },
    ],
  }],
}
const sse = (text: string) => [
  ['message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }],
  ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }],
  ['content_block_delta', { index: 0, delta: { type: 'text_delta', text } }],
  ['content_block_stop', { index: 0 }],
  ['message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 2 } }],
  ['message_stop', {}],
].map(([type, d]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...(d as object) })}\n\n`).join('')

async function pretendClaude(page: Page, reply: { status?: number; body?: string } = {}) {
  const sent: string[] = []
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
  await page.route('https://api.anthropic.com/**', async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    sent.push(route.request().postData() ?? '')
    await route.fulfill({ status: reply.status ?? 200, headers: { ...cors, 'content-type': reply.status ? 'application/json' : 'text/event-stream', 'x-should-retry': 'false' }, body: reply.body ?? sse(JSON.stringify(answer)) })
  })
  return sent
}
const withKey = (page: Page) => page.addInitScript(() => localStorage.setItem('network-map-settings', JSON.stringify({ apiKey: 'test-key' })))
const open = async (page: Page) => { await page.goto(''); await page.getByRole('button', { name: 'Add my first project' }).click() }
const story = 'Last spring I ran the open day. Ana Test (ana@example.com, +358 40 123 4567) sorted the budget, Marco Test built the booking page.'

test('paste, read, check, save, see the people; the same person is not added twice', async ({ page }, info) => {
  const sent = await pretendClaude(page)
  await withKey(page)
  await open(page)
  await page.getByLabel(/Tell it like you would tell a friend/).fill(story)
  await expect(page.getByText('2 phone numbers, emails or links in this text will be taken out')).toBeVisible()
  await expect(page.getByText('sent to Claude (Anthropic)')).toBeVisible()
  await page.screenshot({ path: info.outputPath('text.png'), fullPage: true })
  expect(sent).toEqual([]) // nothing leaves before the button is pressed
  await page.getByRole('button', { name: 'Read this project' }).click()

  await expect(page.getByLabel('Project name')).toHaveValue('Spring open day')
  await openPeople(page)
  expect(sent).toHaveLength(1)
  expect(sent[0]).toContain('Marco Test')
  expect(sent[0]).not.toContain('ana@example.com')
  expect(sent[0]).not.toContain('123 4567')
  await page.getByLabel('Wrong Person', { exact: true }).uncheck()
  await page.getByLabel('Keep skill Juggling').uncheck()
  await page.screenshot({ path: info.outputPath('check.png'), fullPage: true })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('button', { name: 'Save', exact: true }).click()

  await expect(page.getByText('2 people added from Spring open day')).toBeVisible() // back on the map
  await expect(page.getByRole('group', { name: 'Map of your people' }).getByRole('button', { name: /^Ana Test, / })).toBeVisible()
  await page.getByRole('button', { name: 'Menu' }).click(); await page.getByRole('navigation').getByRole('button', { name: 'People', exact: true }).click()
  await expect(page.getByText('Ana Test')).toBeVisible()
  await expect(page.getByText('Budgeting', { exact: true })).toBeVisible()
  await expect(page.getByText('Wrong Person')).toBeHidden()
  await expect(page.getByText('Juggling')).toBeHidden()
  await page.screenshot({ path: info.outputPath('people.png'), fullPage: true })

  await page.getByRole('button', { name: 'Map', exact: true }).click()
  await page.getByRole('button', { name: 'Later' }).click() // the backup reminder
  await page.getByRole('button', { name: 'Add a project' }).click()
  await page.getByLabel(/Tell it like you would tell a friend/).fill(story)
  await page.getByRole('button', { name: 'Read this project' }).click()
  await expect(page.getByLabel(/Same person as Ana Test/)).toBeChecked()
  await page.getByLabel('Wrong Person', { exact: true }).uncheck()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText(/added from Spring open day/)).toBeVisible()
  await page.getByRole('button', { name: 'Menu' }).click(); await page.getByRole('navigation').getByRole('button', { name: 'People', exact: true }).click()
  await expect(page.getByRole('listitem')).toHaveCount(2)
  expect(sent[1]).toContain('Budgeting') // known skills are offered for reuse
})

test('contact details are sent only when ticked', async ({ page }) => {
  const sent = await pretendClaude(page)
  await withKey(page)
  await open(page)
  await page.getByLabel(/Tell it like you would tell a friend/).fill(story)
  await page.getByLabel('Send contact details too').check()
  await page.getByRole('button', { name: 'Read this project' }).click()
  await expect(page.getByLabel('Project name')).toBeVisible()
  expect(sent[0]).toContain('ana@example.com')
})

test('a refused key says so and keeps the text', async ({ page }) => {
  await pretendClaude(page, { status: 401, body: JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'x' } }) })
  await withKey(page)
  await open(page)
  await page.getByLabel(/Tell it like you would tell a friend/).fill(story)
  await page.getByRole('button', { name: 'Read this project' }).click()
  await expect(page.getByText('did not accept your API key')).toBeVisible()
  await expect(page.getByLabel(/Tell it like you would tell a friend/)).toHaveValue(story)
})

test('works without a key, and asks before losing what was typed', async ({ page }) => {
  const sent = await pretendClaude(page)
  const asked: string[] = []
  page.on('dialog', (d) => { asked.push(d.message()); d.dismiss() })
  await open(page)
  await expect(page.getByRole('button', { name: 'Read this project' })).toBeHidden()
  await page.getByRole('button', { name: 'Fill it in myself' }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Give each project')).toBeVisible()
  await page.getByLabel('Project name').fill('Choir trip')
  await page.getByLabel('Name', { exact: true }).fill('Olga Test')
  await page.getByLabel('Skill', { exact: true }).fill('Singing')
  await page.getByRole('button', { name: 'Map', exact: true }).click()
  expect(asked).toHaveLength(1)
  await expect(page.getByLabel('Project name')).toHaveValue('Choir trip')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('1 person added from Choir trip')).toBeVisible()
  await page.getByRole('button', { name: 'Menu' }).click(); await page.getByRole('navigation').getByRole('button', { name: 'People', exact: true }).click()
  await expect(page.getByText('Singing')).toBeVisible()
  expect(sent).toEqual([])
})

const pdf = (words: string) => {
  const stream = words && `BT /F1 18 Tf 50 700 Td (${words}) Tj ET`
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', '<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>', `<</Length ${stream.length}>>\nstream\n${stream}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>']
  let out = '%PDF-1.4\n'
  const at = objects.map((o, i) => { const n = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return n })
  const xref = out.length
  out += `xref\n0 6\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`
  return { name: 'x.pdf', mimeType: 'application/pdf', buffer: Buffer.from(out) }
}

test('a PDF is read on the device; scans and broken files get a plain message', async ({ page }) => {
  const outside: string[] = []
  page.on('request', (r) => { if (!/^(http:\/\/localhost:4173|blob:|data:)/.test(r.url())) outside.push(r.url()) })
  const blocked: string[] = []
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) blocked.push(m.text()) })
  await open(page)
  await page.getByLabel('Open a PDF').setInputFiles({ name: 'x.pdf', mimeType: 'application/pdf', buffer: Buffer.from('nope') })
  await expect(page.getByText('could not be opened')).toBeVisible()
  await page.getByLabel('Open a PDF').setInputFiles(pdf(''))
  await expect(page.getByText('only pictures of pages')).toBeVisible()
  await page.getByLabel('Open a PDF').setInputFiles(pdf('Ana sorted the budget'))
  await expect(page.getByLabel(/Tell it like you would tell a friend/)).toHaveValue('Ana sorted the budget')
  expect(outside).toEqual([])
  expect(blocked).toEqual([])
})

test('the browser blocks requests to any other address', async ({ page }) => {
  await page.goto('')
  expect(await page.evaluate(() => fetch('https://example.com/').then(() => 'sent', () => 'blocked'))).toBe('blocked')
})
