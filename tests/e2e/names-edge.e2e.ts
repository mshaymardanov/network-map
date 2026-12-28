import { expect, test, type Page } from '@playwright/test'

const emptyData = { people: [], projects: [], projectMembers: [], skills: [], personSkills: [], connections: [], tasks: [], taskMatches: [], asks: [], offers: [], nudges: [] }
type P = { name: string; skills?: [string, number?][]; [k: string]: unknown }
function dataFor(list: P[]) {
  const labels = [...new Set(list.flatMap((p) => (p.skills ?? []).map(([l]) => l)))]
  return { ...emptyData,
    people: list.map(({ skills: _, ...p }, i) => ({ id: i + 1, circle: 'Book club', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '2026-03-02', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...p })),
    skills: labels.map((label, i) => ({ id: i + 1, label, taxonomyRef: '', parentId: null })),
    personSkills: list.flatMap((p, i) => (p.skills ?? []).map(([l, level = 2]) => ({ personId: i + 1, skillId: labels.indexOf(l) + 1, level, example: '', confirmedByUser: true }))).map((x, i) => ({ id: i + 1, ...x })) }
}
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const panel = (page: Page) => page.getByRole('region', { name: 'Who can help, on the map' })
const menu = async (page: Page, name: string) => { await button(page, 'Menu').click(); await button(page, name).click() }
async function restore(page: Page, data: unknown) {
  await page.addInitScript((theme) => localStorage.setItem('network-map-settings', JSON.stringify({ apiKey: '', theme, lastBackup: new Date().toISOString() })), test.info().project.name.includes('light') ? 'light' : 'dark')
  await page.goto('')
  if (!data) return
  await menu(page, 'Settings')
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click()
}
async function task(page: Page, skills: string[]) {
  await page.getByLabel('What do you need help with?').fill('Plan a garden party')
  await button(page, 'List the skills myself').click()
  for (const [i, s] of skills.entries()) { if (i) await button(page, '+ Add a skill').click(); await page.getByLabel('Skill', { exact: true }).nth(i).fill(s) }
  await button(page, 'See who can help').click()
}
test.use({ serviceWorkers: 'block' })
// Long names next to the screen edge on a phone (made-up people).
test('long names of people who can help are never cut off at the screen edge', async ({ page }) => {
  await restore(page, dataFor([
    { name: 'Ada Example', skills: [['Budgeting', 4]] },
    { name: 'Bo Sample', skills: [['Budgeting', 2]], lastContact: '' },
    { name: 'Cy Madeup', skills: [['Catering', 3]], lastContact: '2023-01-05' },
    { name: 'Di Fictional Very-Long-Surname-Person', skills: [['Catering', 1]], reach: ['Garden centres'] },
    { name: 'Ed Placeholder', introduce: ['Florists'] },
  ]))
  await button(page, 'Get help with a task').click()
  await task(page, ['Budgeting', 'Catering', 'Florists', 'Garden centres', 'Juggling'])
  await expect(panel(page)).toBeVisible()
  await page.waitForTimeout(1500)
  const cut = await page.evaluate(() => [...document.querySelectorAll('svg.map text.name:not(.gone)')].map((t) => t.getBoundingClientRect()).filter((r) => r.width && (r.left < 0 || r.right > innerWidth)).length)
  expect(cut).toBe(0)
})
