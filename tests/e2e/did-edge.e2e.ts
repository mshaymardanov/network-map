import { expect, test, type Page } from '@playwright/test'

// Edge cases for "From what they did": many people, long words at 320 px, dark mode, double taps, leaving and coming back, keyboard. Made-up people only.
test.use({ serviceWorkers: 'block' })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const person = (id: number, name: string) => ({ id, name, circle: 'Partners', relationshipType: 'work', contactFrequency: 'rarely', lastContact: id % 2 ? '2024-01-04' : '2026-10-04', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private' })
const project = (id: number, name: string, start: string) => ({ id, name, description: '', start, end: '', source: 'typed', rawText: '', visibility: 'private' })
const long = 'Coordinated the Moodle course migration for all regional adult education centres and trained the trainers'
const people = Array.from({ length: 25 }, (_, i) => person(i + 1, `Person${String.fromCharCode(65 + i)} Longsurnameexample-Sampleton`))
const data = {
  people,
  projects: [project(1, 'Learning Together Across Borders Through Digital Platforms For Adults', '2022-03-01'), project(2, 'Undated pilot', '')],
  projectMembers: [...people.map((p, i) => ({ id: i + 1, projectId: 1, personId: p.id, role: i ? 'Moodle tutor' : long, example: '', skillIds: [], confirmedByUser: true })),
    { id: 30, projectId: 2, personId: 1, role: 'Moodle admin', example: '', skillIds: [], confirmedByUser: true }],
  skills: [{ id: 1, label: 'Moodle', taxonomyRef: '', parentId: null }],
  personSkills: [],
  tasks: [{ id: 1, description: 'Run the online course', date: '2026-12-01', status: 'open', kind: 'practical', skillIds: [1], similar: [] }],
  asks: [], connections: [], taskMatches: [], offers: [], nudges: [],
}
async function start(page: Page, dark = false) {
  await page.addInitScript((theme) => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ apiKey: '', theme, lastBackup: new Date().toISOString(), insightsOff: true, nudgeFrom: '2999-01-01', lastReview: '2999-01-01' })) }, dark ? 'dark' : 'light')
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click()
}
const openTask = async (page: Page) => { await button(page, 'Menu').click(); await button(page, 'Tasks').click(); await button(page, /^Run the online course/).click() }
const noOverflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)

for (const dark of [false, true]) test(`25 people on the map panel at 320 px, ${dark ? 'dark' : 'light'}: three shown, "Show 22 more", all half lit, nothing wider than the screen`, async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await start(page, dark)
  await openTask(page)
  await button(page, 'Show on the map').click()
  const panel = page.getByRole('region', { name: 'Who can help, on the map' })
  await expect(panel.locator('li strong')).toHaveCount(3)
  await expect(panel.getByRole('button', { name: 'Show 22 more' })).toBeVisible()
  await expect(page.locator('svg.map g[data-id].half')).toHaveCount(25)
  await page.waitForTimeout(800)
  await page.screenshot({ path: info.outputPath(`320-${dark}.png`) })
  expect(await noOverflow(page)).toBe(true)
  await panel.getByRole('button', { name: 'Show 22 more' }).click()
  await expect(panel.locator('li strong')).toHaveCount(25)
  for (const b of await panel.getByRole('button', { name: /^Yes, they can do this: / }).all()) expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await page.screenshot({ path: info.outputPath(`320-${dark}-all.png`), fullPage: true })
  expect(await noOverflow(page)).toBe(true)
})

test('a double tap on Yes adds the skill once; Undo takes it back once', async ({ page }) => {
  await start(page)
  await openTask(page)
  const need = page.getByRole('region', { name: 'Moodle' })
  await need.getByRole('button', { name: /^Yes, they can do this: PersonB / }).dblclick()
  await expect(page.getByText('PersonB now has Moodle ("Can do it"), so you can ask them.')).toBeVisible()
  await expect(need.getByRole('button', { name: 'Ask PersonB' })).toHaveCount(1)
  const count = () => page.evaluate(() => new Promise<number>((ok) => { const r = indexedDB.open('network-map'); r.onsuccess = () => { const q = r.result.transaction('personSkills').objectStore('personSkills').count(); q.onsuccess = () => ok(q.result) } }))
  expect(await count()).toBe(1)
  await button(page, 'Undo').click()
  expect(await count()).toBe(0)
  await expect(need.getByRole('button', { name: /^Yes, they can do this: PersonB / })).toBeVisible()
})

test('Yes by keyboard; after leaving and coming back the skill stays and the person can be asked', async ({ page }) => {
  await start(page)
  await openTask(page)
  const need = page.getByRole('region', { name: 'Moodle' })
  const yes = need.getByRole('button', { name: /^Yes, they can do this: PersonC / })
  await yes.focus(); await page.keyboard.press('Enter')
  await expect(need.getByRole('button', { name: 'Ask PersonC' })).toBeVisible()
  await button(page, 'Tasks').click(); await button(page, /^Run the online course/).click()
  await expect(need.getByRole('button', { name: 'Ask PersonC' })).toBeVisible()
  await expect(button(page, 'Undo')).toHaveCount(0) // the Undo offer does not survive leaving the page
})
