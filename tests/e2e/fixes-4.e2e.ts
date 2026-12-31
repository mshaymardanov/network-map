import { expect, test, type Page } from '@playwright/test'

// Small fixes: combining the same person twice, the backup reminder, counts. Made-up people only.
test.use({ serviceWorkers: 'block' })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const person = (id: number, name: string, more = {}) => ({ id, name, circle: 'Hill College', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '2026-10-04', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more })
const data = {
  people: [person(1, 'Dr. Piotr Zielny', { contacts: [{ kind: 'email', value: 'p@z.test' }] }), person(2, 'Piotr Zielny', { circle: 'River Lab', contacts: [{ kind: 'phone', value: '123 456' }] }), person(3, 'Ana Costa')],
  projects: [{ id: 1, name: 'One', description: '', start: '2020-01-01', end: '', source: 'typed', rawText: '', visibility: 'private' }, { id: 2, name: 'Two', description: '', start: '2023-01-01', end: '', source: 'typed', rawText: '', visibility: 'private' }],
  projectMembers: [{ id: 1, projectId: 1, personId: 1, role: 'evaluation', example: '', skillIds: [], confirmedByUser: true }, { id: 2, projectId: 2, personId: 2, role: 'budget', example: '', skillIds: [], confirmedByUser: true }],
  skills: [{ id: 1, label: 'Budgeting', taxonomyRef: '', parentId: null }], personSkills: [{ id: 1, personId: 2, skillId: 1, level: 3, example: '', confirmedByUser: true }],
  connections: [{ id: 1, personA: 2, personB: 3 }], tasks: [], taskMatches: [], asks: [], offers: [], nudges: [],
}
async function start(page: Page, settings: object = { lastBackup: new Date().toISOString() }) {
  await page.addInitScript((s) => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ insightsOff: true, nudgeFrom: '2999-01-01', lastReview: '2999-01-01', ...s })) }, settings)
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
}

test('"This is the same person as…" asks first, then keeps all projects, skills, contacts and links', async ({ page }) => {
  await start(page)
  await expect(page.getByText('Saved on this device: 3 people, 2 projects, 1 skill.')).toBeVisible()
  await button(page, 'Map').click(); await button(page, 'Menu').click(); await button(page, 'People').click()
  await button(page, /^Dr\. Piotr Zielny/).click()
  await page.getByText('This is the same person as…').click()
  const pick = page.getByLabel('The same person as')
  await expect(pick.locator('option').nth(1)).toHaveText('Piotr Zielny') // the same name first
  await pick.selectOption({ label: 'Piotr Zielny' })
  let asked = ''
  page.once('dialog', (d) => { asked = d.message(); d.dismiss() })
  await button(page, 'Combine them').click()
  expect(asked).toContain('Combine Piotr Zielny into Dr. Piotr Zielny?')
  await expect(page.getByText(/Combined/)).toHaveCount(0) // said no: nothing changed
  page.once('dialog', (d) => d.accept())
  await button(page, 'Combine them').click()
  await expect(page.getByText('Combined: everything from Piotr Zielny is now here.')).toBeVisible()
  await expect(page.getByText('Budgeting')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Email' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Call' })).toBeVisible()
  await button(page, 'People').first().click()
  await expect(page.locator('ul.people li')).toHaveCount(2)
})

test('the backup reminder does not hide "Add a project" and "Get help with a task"', async ({ page }) => {
  await start(page, { lastBackup: '' })
  await button(page, 'Map').click()
  const card = page.getByRole('region', { name: 'Time for a backup' })
  await expect(card).toBeVisible()
  await expect(button(page, 'Add a project')).toBeVisible()
  await expect(button(page, 'Get help with a task')).toBeVisible()
  await button(page, 'Get help with a task').click()
  await expect(page.getByRole('heading', { name: 'Get help with a task', level: 1 })).toBeVisible()
  await expect(page.getByPlaceholder(/external evaluation/)).toBeVisible()
})
