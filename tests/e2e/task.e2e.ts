import { expect, test, type Page } from '@playwright/test'
import { makeReal } from './real'

test.use({ serviceWorkers: 'block' })

async function pretendClaude(page: Page, answer: unknown) {
  await page.addInitScript(() => localStorage.setItem('network-map-settings', JSON.stringify({ apiKey: 'test-key', lastBackup: new Date().toISOString() })))
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, sent: string[] = []
  const events = [
    ['message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }],
    ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }], ['content_block_delta', { index: 0, delta: { type: 'text_delta', text: JSON.stringify(answer) } }], ['content_block_stop', { index: 0 }],
    ['message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 2 } }], ['message_stop', {}],
  ].map(([type, d]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...(d as object) })}\n\n`).join('')
  await page.route('https://api.anthropic.com/**', (route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    sent.push(route.request().postData() ?? '')
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body: events })
  })
  return sent
}
const sample = async (page: Page) => {
  await page.goto('')
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.getByRole('button', { name: 'Load sample people' }).click()
  await expect(page.getByText('Sample people loaded')).toBeVisible()
  await makeReal(page) // real people, so the backup reminder shows as before
  await page.getByRole('button', { name: 'Map', exact: true }).click()
}

test('core loop: task, skills, who can help; nobody has it, so add someone', async ({ page }, info) => {
  const sent = await pretendClaude(page, { kind: 'practical', skills: [{ label: 'Mobile app design', similar: ['Web development'] }, { label: 'App store publishing', similar: [] }, { label: 'Wrong skill', similar: [] }] })
  await sample(page)
  await page.getByRole('button', { name: 'Get help with a task' }).click()
  await page.getByLabel('What do you need help with?').fill('Design and build a mobile app')
  await expect(page.getByText('sent to Claude (Anthropic)')).toBeVisible()
  await page.screenshot({ path: info.outputPath('new.png'), fullPage: true })
  expect(sent).toEqual([])
  await page.getByRole('button', { name: 'Find who can help' }).click()
  await page.getByLabel('Keep skill Wrong skill').uncheck()
  await page.screenshot({ path: info.outputPath('check.png'), fullPage: true })
  await page.getByRole('button', { name: 'See who can help' }).click()
  await page.getByRole('button', { name: 'See the full list' }).click() // the task opens on the map first

  expect(sent).toHaveLength(1)
  expect(sent[0]).toContain('Design and build a mobile app')
  expect(sent[0]).toContain('Photography')
  expect(sent[0]).not.toMatch(/Lena|Berg|Old office|example\.com|\+358/) // no people, circles or contact details

  const design = page.getByRole('region', { name: 'Mobile app design' })
  await expect(design.getByRole('listitem').first()).toContainText('Hal Gate') // the sample's most experienced in it
  await expect(design).toContainText('Similar skill: Web development')
  await expect(design).not.toContainText('Not in touch for a year or more')
  await page.screenshot({ path: info.outputPath('short.png'), fullPage: true })
  await design.getByRole('button', { name: /^Show \d+ more$/ }).click()
  await expect(design).toContainText('Not in touch for a year or more')
  await expect(design.getByRole('button', { name: /^Show/ })).toHaveCount(0)
  const store = page.getByRole('region', { name: 'App store publishing' })
  await expect(store).toContainText('Nobody on your map has this skill yet')
  await expect(store.getByRole('listitem').first()).toContainText('Lena Berg')
  await expect(page.getByRole('region', { name: 'Wrong skill' })).toHaveCount(0)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.screenshot({ path: info.outputPath('task.png'), fullPage: true })

  await store.getByRole('button', { name: 'Yes, add them' }).click()
  await expect(page.getByLabel('Skill', { exact: true })).toHaveValue('App store publishing')
  await page.getByLabel('Name', { exact: true }).fill('Olga Test')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('Person added.')).toBeVisible()
  await expect(store.getByRole('listitem')).toHaveCount(1)
  await store.getByRole('button', { name: /Olga Test/ }).click()
  await expect(page.getByRole('heading', { name: 'Olga Test' })).toBeVisible()
  await page.getByRole('button', { name: 'Task', exact: true }).click()

  await page.getByRole('button', { name: 'Mark as done' }).click()
  await expect(page.getByRole('button', { name: 'Open again' })).toBeVisible()
  await page.getByRole('button', { name: 'Tasks', exact: true }).click()
  await page.getByRole('button', { name: /Design and build/ }).click()
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Delete this task' }).click()
  await expect(page.getByText('Task deleted.')).toBeVisible()
  await expect(page.getByRole('listitem')).toHaveCount(0)
})

test('without a key: skills by hand; the kind of help changes who comes first', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString() })))
  await sample(page)
  await page.getByRole('button', { name: 'Get help with a task' }).click()
  await expect(page.getByRole('button', { name: 'Find who can help' })).toBeHidden()
  await page.getByLabel('What do you need help with?').fill('Poster for the choir')
  await page.getByRole('button', { name: 'List the skills myself' }).click()
  await page.getByRole('button', { name: 'See who can help' }).click()
  await expect(page.getByText('Add at least one skill')).toBeVisible()
  await page.getByLabel('Skill', { exact: true }).fill('photography')
  await page.getByRole('button', { name: 'See who can help' }).click()
  await page.getByRole('button', { name: 'See the full list' }).click() // the task opens on the map first
  const people = page.getByRole('region', { name: 'Photography' }).getByRole('listitem')
  const ties = async () => (await people.allInnerTexts()).filter((x) => !x.includes('could help you get back')).map((x) => x.includes('Strong tie'))
  await expect(people.first()).toBeVisible()
  await page.getByLabel('What kind of help is it?').selectOption('support')
  await expect(page.getByText('People you are close to are usually the first to help')).toBeVisible()
  await expect.poll(async () => (await ties())[0]).toBe(true)
  await page.getByLabel('What kind of help is it?').selectOption('information')
  await expect.poll(async () => (await ties())[0]).toBe(false)
})
