import { expect, test, type Page } from '@playwright/test'

test.use({ serviceWorkers: 'block' })

// The whole version 1 loop from an empty app. Claude is never contacted: its two answers are written here, in order.
const answers = [
  { projects: [{ name: 'Spring open day', description: 'An open day for 80 guests.', start: '2026-03-01', end: '2026-05-31', people: [
    { name: 'Ana Test', organisation: 'Old office', relationship: 'work', role: 'Sorted the budget', example: 'Kept costs down', skills: [{ label: 'Budgeting', level: 3, example: 'Sorted the budget' }], contacts: [] },
    { name: 'Marco Test', organisation: 'Old office', relationship: 'friends', role: 'Built the booking page', example: '', skills: [{ label: 'Web development', level: 2, example: '' }], contacts: [] },
  ] }] },
  { kind: 'practical', skills: [{ label: 'Budgeting', similar: [] }] },
]
async function pretendClaude(page: Page) {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, sent: string[] = []
  await page.route('https://api.anthropic.com/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    const text = JSON.stringify(answers[sent.length])
    sent.push(route.request().postData() ?? '')
    const body = [
      ['message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }],
      ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }], ['content_block_delta', { index: 0, delta: { type: 'text_delta', text } }], ['content_block_stop', { index: 0 }],
      ['message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 2 } }], ['message_stop', {}],
    ].map(([type, d]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...(d as object) })}\n\n`).join('')
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body })
  })
  return sent
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })

test('core loop from an empty app: add a project, the map builds itself, describe a task, see who can help, send a focused ask', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('network-map-settings', JSON.stringify({ apiKey: 'test-key', lastBackup: '2099-01-01T00:00:00Z' }))
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (s: string) => { (window as unknown as { copied: string }).copied = s } } })
  })
  const sent = await pretendClaude(page)
  await page.goto('')

  await button(page, 'Add my first project').click()
  await page.getByLabel(/Tell it like you would tell a friend/).fill('Last spring I ran the open day. Ana Test (ana@example.com, +358 40 123 4567) sorted the budget, Marco Test built the booking page.')
  await button(page, 'Read this project').click()
  await button(page, 'Save').click()
  await expect(page.getByText(/^2 people added from /)).toBeVisible() // back on the map, not the People list
  const map = page.getByRole('group', { name: 'Map of your people' })
  await expect(map.getByRole('button', { name: 'Ana Test, Work' })).toBeVisible()
  await expect(map.getByRole('button', { name: 'Marco Test, Friends' })).toBeVisible()

  await button(page, 'Get help with a task').click()
  await page.getByLabel('What do you need help with?').fill('Plan the budget for a summer camp')
  await button(page, 'Find who can help').click()
  await button(page, 'See who can help').click()
  await page.getByRole('button', { name: 'See the full list' }).click() // the task opens on the map first
  const budget = page.getByRole('region', { name: 'Budgeting' })
  await expect(budget.getByRole('listitem').first()).toContainText('Ana Test')

  await button(page, 'Ask Ana').click()
  await expect(page.getByLabel('Your message')).toHaveValue(/^Hi Ana,[\s\S]*Plan the budget for a summer camp[\s\S]*Spring open day/)
  await button(page, 'Copy message').click()
  await expect(page.getByText('Copied. Now paste it')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { copied: string }).copied)).toMatch(/^Hi Ana,/)

  expect(sent).toHaveLength(2) // one for the project, one for the task; the ask is written on the device
  for (const body of sent) expect(body).not.toMatch(/ana@example\.com|123 4567/)
  expect(sent[1]).not.toMatch(/Ana Test|Marco Test|Old office/) // the task step gets no names or circles
})
