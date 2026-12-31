import { expect, test, type Page } from '@playwright/test'
import { openPeople } from './open-people'
import { makeReal } from './real'

// No Claude key anywhere in this file: the free route through the person's own AI chat.
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const project = { projects: [{ name: 'Autumn workshop', description: 'Two days of repair', start: '2025-09-01', end: '2025-09-30',
  people: [{ name: 'Ada Test', organisation: 'Repair club', relationship: 'community', role: 'Host', example: 'Ran it', skills: [{ label: 'Running workshops', level: 4, example: 'Ran both days' }] }] }] }
const story = 'In autumn I ran a repair workshop with Ada Test (ada@example.com) from the repair club.'

async function copyFor(page: Page) {
  await button(page, 'Copy for my AI chat').click()
  // Copying may be refused by the test browser; then the text is shown to copy by hand.
  await expect(page.getByText(/^Copied\.|^Copying did not work here/)).toBeVisible()
}

test('project: copy, a bad answer keeps the text, a good answer opens the check screen, nothing saved before Save', async ({ page }, info) => {
  const outside: string[] = []
  page.on('request', (r) => { if (!/^(http:\/\/localhost:4173|blob:|data:)/.test(r.url())) outside.push(r.url()) })
  await page.goto('')
  await button(page, 'Add my first project').click()
  await expect(page.getByRole('heading', { name: 'Use my own AI chat (free)' })).toBeVisible()
  await expect(page.getByText('This text goes to the AI chat you choose. Leave out anything private.')).toBeVisible()
  await expect(button(page, 'Copy for my AI chat')).toBeDisabled()
  const text = page.getByLabel(/Tell it like you would tell a friend/)
  await text.fill(story)
  await expect(page.getByText('1 phone number, email or link is left out.')).toBeVisible()
  await copyFor(page)
  const shown = page.getByLabel('Text for your AI chat')
  if (await shown.count()) {
    await expect(shown).toHaveValue(/Reply with only one JSON object/)
    await expect(shown).not.toHaveValue(/ada@example\.com/)
  }

  const answer = page.getByLabel('Paste the answer')
  await answer.fill('Sorry, I cannot help with that.')
  await button(page, 'Read the answer').click()
  await expect(page.getByText(/not in the format the app asked for.*Your own text is still here/)).toBeVisible()
  await answer.fill(JSON.stringify(project).slice(0, 60))
  await button(page, 'Read the answer').click()
  await expect(page.getByText(/stop in the middle/)).toBeVisible()
  await expect(text).toHaveValue(story)

  // The page reloads while the person is in their AI chat: text and pasted answer come back.
  await answer.fill('Here you go:\n```json\n' + JSON.stringify(project, null, 2) + '\n```')
  await page.reload()
  await expect(page.getByLabel(/Tell it like you would tell a friend/)).toHaveValue(story)
  await expect(page.getByLabel('Paste the answer')).toHaveValue(/Autumn workshop/)
  await button(page, 'Read the answer').click()

  await expect(page.getByLabel('Project name')).toHaveValue('Autumn workshop')
  await openPeople(page)
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Ada Test')
  await expect(page.getByLabel('Skill', { exact: true })).toHaveValue('Running workshops')
  // Still on the check screen after a reload, and nothing saved yet.
  await page.reload()
  await expect(page.getByLabel('Project name')).toHaveValue('Autumn workshop')
  expect(await page.evaluate(() => new Promise((ok) => { const r = indexedDB.open('network-map'); r.onsuccess = () => { const tx = r.result.transaction('people'); const c = tx.objectStore('people').count(); c.onsuccess = () => ok(c.result) } }))).toBe(0)
  await button(page, 'Save').click()
  await expect(page.getByText('1 person added from Autumn workshop')).toBeVisible() // back on the map
  await expect(page.getByRole('group', { name: 'Map of your people' }).getByRole('button', { name: /^Ada Test, / })).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Project name')).toHaveCount(0) // the finished draft is gone
  await page.screenshot({ path: info.outputPath('after.png') })
  expect(outside).toEqual([])
})

test('task and tone through the AI chat', async ({ page }) => {
  page.on('dialog', (d) => d.accept())
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await button(page, 'Load sample people').click()
  await expect(page.getByText('60 people, 5 projects, 12 skills')).toBeVisible()
  await makeReal(page) // real people, so the backup reminder shows as before
  await button(page, 'Map').click(); await button(page, 'Later').click()
  await button(page, 'Get help with a task').click()
  await page.getByLabel('What do you need help with?').fill('Plan the money for the spring festival')
  await copyFor(page)
  await page.getByLabel('Paste the answer').fill('{"kind": "practical", "skills": [{"label": "budgeting", "similar": []}]}')
  await button(page, 'Read the answer').click()
  await expect(page.getByLabel('Skill', { exact: true })).toHaveValue('Budgeting')
  await button(page, 'See who can help').click()
  await page.getByRole('button', { name: 'See the full list' }).click() // the task opens on the map first
  const region = page.getByRole('region', { name: 'Budgeting' })
  await region.getByRole('button', { name: /^Ask / }).first().click()

  const message = page.getByLabel('Your message')
  await expect(message).not.toHaveValue('')
  await page.getByLabel('How should it sound?').selectOption('formal')
  await copyFor(page)
  await expect.poll(() => page.evaluate(() => localStorage.getItem('network-map-draft'))).toContain('"marks":{') // saved before leaving for the chat
  await page.reload() // back from the AI chat on an iPhone
  await page.getByLabel('Paste the answer').fill('{"message": "Dear [mark 1], would you have a moment to look at a budget with me?"}')
  await button(page, 'Read the answer').click()
  await expect(message).toHaveValue(/^Dear \S+, would you have a moment to look at a budget with me\?$/)
  await expect(message).not.toHaveValue(/\[mark/)
  await button(page, 'Undo').click()
  await expect(message).not.toHaveValue(/^Dear /)
})
