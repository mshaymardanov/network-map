import { expect, test, type Page } from '@playwright/test'
import { openPeople } from './open-people'
import { makeReal } from './real'

// Edge cases for "Use my own AI chat" and the kept draft. All names and texts are made up.
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const DRAFT = 'network-map-draft'
const draft = (page: Page) => page.evaluate((k) => localStorage.getItem(k), DRAFT)
// As if this tab saved it: only that tab reopens the screen after a reload.
const setDraft = (page: Page, value: unknown) => page.evaluate(([k, v]) => { localStorage.setItem(k, JSON.stringify(v)); sessionStorage.setItem('network-map-draft-here', '1') }, [DRAFT, value] as const)
function watchOutside(page: Page) {
  const outside: string[] = []
  page.on('request', (r) => { if (!/^(http:\/\/localhost:4173|blob:|data:)/.test(r.url())) outside.push(r.url()) })
  return outside
}
async function sample(page: Page) {
  page.on('dialog', (d) => d.accept())
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await button(page, 'Load sample people').click()
  await expect(page.getByText('60 people, 5 projects, 12 skills')).toBeVisible()
  await makeReal(page) // real people, so the backup reminder shows as before
  await button(page, 'Map').click(); await button(page, 'Later').click()
}
async function copyFor(page: Page) {
  await button(page, 'Copy for my AI chat').click()
  await expect(page.getByText(/^Copied\.|^Copying did not work here/)).toBeVisible()
}
const taskBox = (page: Page) => page.getByLabel('What do you need help with?')

test('new task: text and needs steps come back after a reload; unticked rows get no hint; leaving clears the draft', async ({ page }) => {
  const outside = watchOutside(page)
  await sample(page)
  await button(page, 'Get help with a task').click()
  await taskBox(page).fill('Find money for the made-up spring fair')
  await page.reload()
  await expect(taskBox(page)).toHaveValue('Find money for the made-up spring fair')

  await copyFor(page)
  await page.getByLabel('Paste the answer').fill('Sure!\n```json\n{"kind": "information", "skills": [{"label": "  grant writing ", "similar": []}, {"label": "BUDGETING", "similar": []}]}\n```')
  await button(page, 'Read the answer').click()
  const skills = page.getByLabel('Skill', { exact: true })
  await expect(skills).toHaveCount(2)
  await expect(skills.nth(0)).toHaveValue('grant writing')
  await expect(skills.nth(1)).toHaveValue('Budgeting') // the existing skill's own spelling
  await expect(button(page, 'Use "Writing grant applications"')).toBeVisible()
  await page.getByLabel('Keep skill grant writing').uncheck()
  await expect(button(page, 'Use "Writing grant applications"')).toHaveCount(0)

  await page.reload() // the needs step, with the untick, survives
  await expect(page.getByLabel('Skill', { exact: true })).toHaveCount(2)
  await expect(page.getByLabel('Keep skill grant writing')).not.toBeChecked()
  await expect(button(page, 'Use "Writing grant applications"')).toHaveCount(0)

  await button(page, 'Map').click() // confirm-leave is accepted above
  await expect.poll(() => draft(page)).toBeNull()
  await page.reload()
  await expect(button(page, 'Menu')).toBeVisible()
  await expect(taskBox(page)).toHaveCount(0)
  expect(outside).toEqual([])
})

test('a draft belongs to one screen, an old draft is ignored, and the screen it opens on clears it when left', async ({ page }) => {
  await page.goto('')
  await setDraft(page, { screen: 'add', saved: Date.now(), data: { text: 'Draft from the add screen' } })
  await page.reload()
  const story = page.getByLabel(/Tell it like you would tell a friend/)
  await expect(story).toHaveValue('Draft from the add screen')

  page.on('dialog', (d) => d.accept())
  await button(page, 'Map').click()
  await button(page, 'Menu').click(); await button(page, 'Tasks').click() // the empty map offers only the first-launch choices
  await button(page, 'Get help with a task').click()
  await expect(taskBox(page)).toHaveValue('')
  await page.reload()
  await expect(taskBox(page)).toHaveCount(0) // nothing kept, so the app opens on the map
  expect(await draft(page)).toBeNull()

  await setDraft(page, { screen: 'add', saved: Date.now() - 25 * 60 * 60 * 1000, data: { text: 'Yesterday' } })
  await page.reload()
  await expect(button(page, 'Add my first project')).toBeVisible()
  await expect(story).toHaveCount(0)
  await button(page, 'Add my first project').click()
  await expect(story).toHaveValue('')

  await setDraft(page, { screen: 'nowhere', saved: Date.now(), data: {} })
  await page.reload()
  await expect(button(page, 'Menu')).toBeVisible()
  await setDraft(page, 'not a draft')
  await page.reload()
  await expect(button(page, 'Menu')).toBeVisible()
})

// A damaged draft, or one written by an older version of the app, must not break the screen: it starts at its first step.
test('a draft in an unexpected shape does not break the app', async ({ page }) => {
  await page.goto('')
  await setDraft(page, { screen: 'newTask', saved: Date.now(), data: { needs: [{}] } })
  await page.reload()
  await expect(page.getByLabel('What do you need help with?')).toBeVisible({ timeout: 3000 })
  await button(page, 'Map').click()
  await setDraft(page, { screen: 'add', saved: Date.now(), data: { rows: [{ name: 'Made up' }] } })
  await page.reload()
  await expect(page.getByLabel(/Tell it like you would tell a friend/)).toBeVisible({ timeout: 3000 })
  await button(page, 'Map').click()
  await expect(button(page, 'Menu')).toBeVisible()
})

test('ask page: pasting before copying keeps the message; an edited message and the step come back after a reload', async ({ page }) => {
  const outside = watchOutside(page)
  await sample(page)
  await button(page, 'Get help with a task').click()
  await taskBox(page).fill('Plan the money for the made-up fair')
  await button(page, 'List the skills myself').click()
  await page.getByLabel('Skill', { exact: true }).fill('Budgeting')
  await button(page, 'See who can help').click()
  await page.getByRole('button', { name: 'See the full list' }).click() // the task opens on the map first
  await page.getByRole('region', { name: 'Budgeting' }).getByRole('button', { name: /^Ask / }).first().click()
  const message = page.getByLabel('Your message')
  await expect(message).not.toHaveValue('')
  const first = await message.inputValue()

  await page.getByLabel('Paste the answer').fill('{"message": "Hello [mark 1], quick question."}')
  await button(page, 'Read the answer').click()
  await expect(page.getByRole('alert').filter({ hasText: 'Your own text is still here.' })).toContainText('Press "Copy for my AI chat" first')
  await expect(message).toHaveValue(first)

  await message.fill(first + ' Made-up extra line.')
  await page.reload()
  await expect(page.getByLabel('Your message')).toHaveValue(first + ' Made-up extra line.')
  await expect(page.getByLabel('Paste the answer')).toHaveValue('{"message": "Hello [mark 1], quick question."}')

  // Copy, then answer with an invented mark: refused, message unchanged.
  await copyFor(page)
  await page.getByLabel('Paste the answer').fill('{"message": "Hello [mark 7]"}')
  await button(page, 'Read the answer').click()
  await expect(page.getByText(/lost a name or a contact detail/)).toBeVisible()
  await expect(message).toHaveValue(first + ' Made-up extra line.')
  expect(outside).toEqual([])
})

test.describe('with a Claude key set', () => {
  test.use({ serviceWorkers: 'block' })

  test('the own-AI-chat route still works inside "Or use my own AI chat" and sends nothing to Claude', async ({ page }) => {
    const outside = watchOutside(page)
    await page.route('https://api.anthropic.com/**', (r) => r.abort())
    await page.addInitScript(() => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ apiKey: 'made-up-test-key' })) })
    await page.goto('')
    await button(page, 'Add my first project').click()
    await expect(button(page, 'Read this project')).toBeVisible()
    await expect(button(page, 'Copy for my AI chat')).toBeHidden() // folded away
    await page.getByLabel(/Tell it like you would tell a friend/).fill('Bo Test (bo@example.com) baked for the made-up fair.')
    await page.getByText('Or use my own AI chat (free)').click()
    await copyFor(page)
    await page.getByLabel('Paste the answer').fill('{"projects": [{"name": "Made-up fair", "description": "", "start": "", "end": "", "people": [{"name": "Bo Test", "skills": [{"label": "Baking", "level": 3}]}]}]}')
    await button(page, 'Read the answer').click()
    await expect(page.getByLabel('Project name')).toHaveValue('Made-up fair')
    await openPeople(page)
    await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Bo Test')
    expect(outside).toEqual([])
  })
})

// BUG (medium): Settings > "Advanced: use a Claude API key" is a <details> whose `open` follows whether a key is set.
// Emptying the key field (select all, delete, to paste a new key) closes the section under the person's fingers, and the
// field they were typing in disappears. Steps: Settings, open "Advanced", type a key, delete it: the section closes.
// src/ui/Settings.tsx `<details class="more" open={!!settings.apiKey}>`.
test('Settings: emptying the key keeps the Advanced section open', async ({ page }) => {
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  await page.getByText('Advanced: use a Claude API key').click()
  const key = page.getByLabel('Your Claude API key')
  await key.fill('made-up-key')
  await key.fill('')
  await expect(key).toBeVisible({ timeout: 2000 })
})

test('close-match buttons are big enough to tap and the paste box can be reached with the keyboard', async ({ page }) => {
  await sample(page)
  await button(page, 'Get help with a task').click()
  await taskBox(page).fill('Apply for money for the made-up fair')
  await button(page, 'List the skills myself').click()
  await page.getByLabel('Skill', { exact: true }).fill('Grant writing')
  await button(page, 'See who can help').click()
  await page.getByRole('button', { name: 'See the full list' }).click() // the task opens on the map first
  const region = page.getByRole('region', { name: 'Grant writing' })
  for (const name of ['Yes, this counts', 'No, not this']) {
    const box = await region.getByRole('button', { name }).boundingBox()
    expect(box!.height, name).toBeGreaterThanOrEqual(44)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)

  await page.goto('') // "Later" on the backup reminder is remembered
  await button(page, 'Get help with a task').click()
  await taskBox(page).fill('Something made up')
  const paste = page.getByLabel('Paste the answer')
  await paste.fill('not json')
  await paste.focus()
  await page.keyboard.press('Tab')
  await expect(button(page, 'Read the answer')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByText(/not in the format the app asked for/)).toBeVisible()
  await expect(taskBox(page)).toHaveValue('Something made up')
})

// The phone preview runs on plain http, where Safari offers no clipboard: the older copy command must still work.
test('project: "Copy for my AI chat" copies without a clipboard, and shows the text when copying is refused', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined })
    document.execCommand = (c: string) => { const a = document.activeElement as HTMLTextAreaElement; (window as any).copied = `${c}:${a.value?.slice(a.selectionStart, a.selectionEnd)}`; return !(window as any).refuse }
  })
  await page.goto('')
  await button(page, 'Add my first project').click()
  await page.getByLabel(/^Tell it like you would tell a friend/).fill('A made-up bake sale with Bo Test')
  await button(page, 'Copy for my AI chat').click()
  await expect(page.getByText(/^Copied\./)).toBeVisible()
  expect(await page.evaluate(() => (window as any).copied)).toMatch(/^copy:[\s\S]*made-up bake sale/)
  await page.evaluate(() => { (window as any).refuse = true })
  await button(page, 'Copy for my AI chat').click()
  await expect(page.getByText(/^Copying did not work here/)).toBeVisible()
})
