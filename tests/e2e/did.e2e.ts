import { expect, test, type Page } from '@playwright/test'

// Finding people by what they did in projects (role and example), without AI. Made-up people only; nothing is sent anywhere.
test.use({ serviceWorkers: 'block' })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const person = (id: number, name: string, more = {}) => ({ id, name, circle: 'Partners', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '2026-10-04', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more })
const project = (id: number, name: string, start: string) => ({ id, name, description: '', start, end: '', source: 'typed', rawText: '', visibility: 'private' })
const member = (id: number, projectId: number, personId: number, role: string, example = '') => ({ id, projectId, personId, role, example, skillIds: [], confirmedByUser: true })
const task = (id: number, description: string, skillIds: number[]) => ({ id, description, date: '2026-12-01', status: 'open', kind: 'practical', skillIds, similar: [] })
const data = {
  people: [person(1, 'Tom Example'), person(2, 'Eva Sample'), person(3, 'Gil Madeup'), person(4, 'Hal Test'), person(5, 'Ivy Test'), person(6, 'Jo Test'), person(7, 'Kit Test')],
  projects: [project(1, 'Green Steps', '2023-02-01'), project(2, 'Blue Paths', '2025-04-01')],
  projectMembers: [member(1, 1, 1, 'Dissemination'), member(2, 2, 2, 'Evaluation lead', 'Wrote the evaluation plan')],
  skills: [{ id: 1, label: 'Recruiting companies', taxonomyRef: '', parentId: null }, { id: 2, label: 'Dissemination', taxonomyRef: '', parentId: null }, { id: 3, label: 'Carpentry', taxonomyRef: '', parentId: null },
    { id: 4, label: 'Grant writing', taxonomyRef: '', parentId: null }, { id: 5, label: 'Writing grant applications', taxonomyRef: '', parentId: null }],
  personSkills: [{ id: 1, personId: 1, skillId: 1, level: 3, example: '', confirmedByUser: true }, ...[3, 4, 5, 6, 7].map((p) => ({ id: p, personId: p, skillId: 4, level: 2, example: '', confirmedByUser: true }))],
  tasks: [task(1, 'Spread the word about the next project', [2]), task(2, 'Build the stage', [3]), task(3, 'Apply for the next grant', [5])],
  asks: [], connections: [], taskMatches: [], offers: [], nudges: [],
}
async function start(page: Page) {
  await page.addInitScript(() => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ apiKey: '', lastBackup: new Date().toISOString(), insightsOff: true, nudgeFrom: '2999-01-01', lastReview: '2999-01-01' })) })
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click()
}
const openTask = async (page: Page, description: string) => { await button(page, 'Menu').click(); await button(page, 'Tasks').click(); await button(page, new RegExp(`^${description}`)).click() }

test('a role finds Tom on the map, half bright, not a gap; "Yes, they can do this" lets you ask, and Undo takes it back', async ({ page }) => {
  await start(page)
  await openTask(page, 'Spread the word')
  await button(page, 'Show on the map').click()
  const panel = page.getByRole('region', { name: 'Who can help, on the map' })
  await expect(panel).toContainText('From what they did')
  await expect(panel).toContainText('Dissemination, in Green Steps (2023)')
  await expect(panel).not.toContainText('Nobody has Dissemination')
  await expect(page.locator('svg.map g[data-id="p1"]')).toHaveClass(/half/)
  await expect(panel).toBeVisible(); await page.waitForTimeout(800)
  await page.screenshot({ path: test.info().outputPath('did-map.png') })
  await panel.getByRole('button', { name: 'Yes, they can do this: Tom Example' }).click()
  await expect(page.getByText('Tom now has Dissemination ("Can do it"), so you can ask them.')).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Ask Tom' })).toBeVisible()
  await button(page, 'Undo').click()
  await expect(panel.getByRole('button', { name: 'Yes, they can do this: Tom Example' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})

test('the task page lists them too; when nothing is found you can look through what everyone did, latest first', async ({ page }) => {
  await start(page)
  await openTask(page, 'Spread the word')
  const need = page.getByRole('region', { name: 'Dissemination' })
  await expect(need.getByRole('heading', { name: 'From what they did' })).toBeVisible()
  await expect(need).toContainText('Dissemination, in Green Steps (2023)')
  await expect(need).not.toContainText('Nobody on your map has this skill yet.')
  await button(page, /Tasks$/).first().click(); await button(page, /^Build the stage/).click()
  const carpentry = page.getByRole('region', { name: 'Carpentry' })
  await expect(carpentry).toContainText('Nobody on your map has this skill yet.')
  await carpentry.getByRole('button', { name: 'Look through what everyone did' }).click()
  await expect(carpentry.locator('li strong')).toHaveText(['Eva Sample', 'Tom Example'])
  await expect(carpentry).toContainText('Evaluation lead · Wrote the evaluation plan, in Blue Paths (2025)')
  await carpentry.getByRole('button', { name: 'Yes, they can do this: Eva Sample' }).click()
  await expect(carpentry.getByRole('button', { name: 'Ask Eva' })).toBeVisible()
})

test('on the map, close matches show names with Yes and No, and "Show N more"', async ({ page }) => {
  await start(page)
  await openTask(page, 'Apply for the next grant')
  await button(page, 'Show on the map').click()
  const panel = page.getByRole('region', { name: 'Who can help, on the map' })
  await expect(panel.locator('li strong')).toHaveText(['Gil Madeup', 'Hal Test', 'Ivy Test'])
  await expect(panel.getByRole('button', { name: 'Show 2 more' })).toBeVisible()
  await panel.getByRole('button', { name: 'Show 2 more' }).click()
  await expect(panel.locator('li strong')).toHaveCount(5)
  await panel.getByRole('button', { name: 'Yes, this counts' }).click()
  await expect(panel.getByRole('button', { name: 'Ask Gil' })).toBeVisible()
})

test('the People search finds roles and examples', async ({ page }) => {
  await start(page)
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await page.getByLabel('Search').fill('evaluation plan')
  await expect(page.locator('ul.people li strong')).toHaveText(['Eva Sample'])
})

test('Undo stays after leaving the page: back to the task, on the task page and on the map, until it is used', async ({ page }) => {
  await start(page)
  await openTask(page, 'Spread the word')
  const need = page.getByRole('region', { name: 'Dissemination' })
  await need.getByRole('button', { name: 'Yes, they can do this: Tom Example' }).click()
  const said = page.getByText('Tom now has Dissemination ("Can do it"), so you can ask them.')
  await expect(said).toBeVisible()
  await button(page, /Tasks$/).first().click(); await button(page, /^Build the stage/).click()
  await expect(said).toBeHidden() // another task: not this one's message
  await button(page, /Tasks$/).first().click(); await button(page, /^Spread the word/).click()
  await expect(said).toBeVisible()
  await button(page, 'Show on the map').click()
  await expect(said).toBeVisible()
  await button(page, 'Undo').click()
  const panel = page.getByRole('region', { name: 'Who can help, on the map' })
  await expect(panel.getByRole('button', { name: 'Yes, they can do this: Tom Example' })).toBeVisible()
  await expect(said).toBeHidden()
})
