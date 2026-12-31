import { expect, test, type Page } from '@playwright/test'

// Edges of the map grouped by project. Made-up people and projects only; nothing is sent anywhere.
test.use({ serviceWorkers: 'block' })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const switchButton = (page: Page, name: string) => page.getByRole('group', { name: 'Show on the map' }).getByRole('button', { name, exact: true })
const first = ['Ada', 'Bo', 'Cy', 'Di', 'Ed', 'Flo', 'Gil', 'Hal', 'Ivy', 'Jo', 'Kit', 'Lu', 'Mo']
const last = ['Example', 'Sample', 'Madeup', 'Test', 'Fiction', 'Placeholder']
const orgs = ['North School', 'River Lab', 'Hill College', 'Coast Office', 'Lake Studio']
const person = (id: number, extra: object = {}) => ({ id, name: `${first[id % first.length]} ${last[Math.floor(id / first.length) % last.length]}`, circle: orgs[id % orgs.length], relationshipType: id % 4 ? 'work' : 'friends', contactFrequency: 'rarely', lastContact: id % 9 === 0 ? '2020-01-01' : '2026-10-04', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...extra })
const project = (id: number, name: string, start: string) => ({ id, name, description: '', start, end: '', source: 'typed', rawText: '', visibility: 'private' })
const empty = { skills: [], personSkills: [], tasks: [], taskMatches: [], asks: [], offers: [], nudges: [] }

function bigData() {
  const projects = Array.from({ length: 16 }, (_, i) => project(i + 1, `Project ${String.fromCharCode(65 + i)}`, `${2019 + Math.floor(i / 2)}-${i % 2 ? '09' : '02'}-01`))
  const members: object[] = []
  let m = 0
  const join = (projectId: number, personId: number) => members.push({ id: ++m, projectId, personId, role: '', example: '', skillIds: [], confirmedByUser: true })
  for (let id = 1; id <= 78; id++) join((id % 16) + 1, id)
  for (let id = 1; id <= 12; id++) join(((id + 5) % 16) + 1, id)
  for (let id = 13; id <= 20; id++) { join(((id + 3) % 16) + 1, id); join(((id + 8) % 16) + 1, id); if (id === 13) [1, 2, 3].forEach((p) => join(p, id)) }
  return { ...empty, people: Array.from({ length: 78 }, (_, i) => person(i + 1)), projects, projectMembers: members, connections: [{ id: 1, personA: 13, personB: 40 }, { id: 2, personA: 13, personB: 41 }] }
}

async function start(page: Page, data: object, theme = 'dark') {
  await page.addInitScript((theme) => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString(), insightsOff: true, nudgeFrom: '2999-01-01', lastReview: '2999-01-01', theme })) }, theme)
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click()
}
/** Every visible name and circle name, with whose it is: labels are made in the same order as dots. */
const shown = (page: Page) => page.evaluate(() => {
  const dots = [...document.querySelectorAll('svg.map g.dot3d')], labels = [...document.querySelectorAll('svg.map text.name')]
  const box = (e: Element) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height } }
  const names = labels.map((e, i) => ({ text: e.textContent ?? '', id: (dots[i] as SVGGElement).dataset.id ?? '', bridge: dots[i].classList.contains('bridge'), number: dots[i].querySelector('text.initial')?.textContent ?? '', gone: e.classList.contains('gone'), ...box(e) })).filter((b) => !b.gone && b.w > 0 && b.id !== 'me')
  const circles = [...document.querySelectorAll('svg.map text.circlename')].map((e) => ({ text: e.textContent ?? '', id: 'circle', bridge: false, number: '', gone: false, ...box(e) })).filter((b) => b.w > 0)
  return { names, circles }
})
type B = { x: number; y: number; w: number; h: number; text: string }
const overlaps = (boxes: B[]) => boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1).map((b) => `${a.text} / ${b.text}`))

for (const size of [null, { width: 320, height: 640 }]) for (const theme of ['dark', 'light']) test(`78 people by project${size ? ' at 320 x 640' : ''}, ${theme}: count every name before a tap`, async ({ page }) => {
  if (size) await page.setViewportSize(size)
  await start(page, bigData(), theme)
  await switchButton(page, 'Projects').click()
  await page.waitForTimeout(3000)
  const { names, circles } = await shown(page)
  const partners = names.filter((n) => !n.bridge)
  await page.screenshot({ path: test.info().outputPath(`by-project-${theme}.png`) })
  expect(partners.length).toBeLessThanOrEqual(5)
  expect(overlaps([...names, ...circles])).toEqual([])
})

test('from the People view, Projects shows the project circles without everyone named', async ({ page }) => {
  await start(page, bigData())
  await switchButton(page, 'People').click()
  await page.waitForTimeout(600)
  await switchButton(page, 'Projects').click()
  await expect(switchButton(page, 'Projects')).toHaveAttribute('aria-pressed', 'true')
  await expect(switchButton(page, 'People')).toHaveAttribute('aria-pressed', 'false')
  await page.waitForTimeout(2500)
  const { names } = await shown(page)
  expect(names.filter((n) => !n.bridge).length).toBeLessThanOrEqual(5)
})

test('odd projects: none recorded, the same name twice, undated, one named "Earlier projects"; a task and a reload keep the choice', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message))
  const people = Array.from({ length: 9 }, (_, i) => person(i + 1))
  await start(page, { ...empty, people: people.slice(0, 8), projects: [], projectMembers: [], connections: [] })
  await switchButton(page, 'Projects').click()
  await expect(page.locator('svg.map g[data-id="p1"]')).toHaveAttribute('aria-label', 'Bo Example, no project together recorded')
  await expect(page.locator('svg.map text.circlename')).toHaveCount(0)
  const projects = [project(1, 'Garden day', '2025-04-01'), project(2, 'garden day', '2024-04-01'), project(3, 'Garden Day', ''), project(4, 'Earlier projects', ''), project(5, 'Bake sale', '2026-01-01')]
  let m = 0
  const members = [[1, 1], [1, 2], [2, 2], [2, 3], [3, 4], [4, 5], [5, 6], [5, 9], [1, 9], [2, 9], [3, 9]].map(([projectId, personId]) => ({ id: ++m, projectId, personId, role: '', example: '', skillIds: [], confirmedByUser: true }))
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...empty, people, projects, projectMembers: members, connections: [] } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click()
  await expect(switchButton(page, 'Projects')).toHaveAttribute('aria-pressed', 'true')
  const circleNames = (await page.locator('svg.map text.circlename').allTextContents()).map((n) => n.replace(/ \d+$/, ''))
  expect(new Set(circleNames).size).toBe(5) // five projects, five different names
  expect(circleNames).toContain('Bake sale')
  expect(circleNames).toEqual(expect.arrayContaining(['garden day (2024)', 'Garden Day (3)'])) // a year, or for an undated one the third of that name
  await expect(page.locator('svg.map g[data-id="p9"]')).toHaveAttribute('aria-label', 'Jo Example, 4 projects together')
  await page.reload()
  await expect(switchButton(page, 'Projects')).toHaveAttribute('aria-pressed', 'true')
  expect(errors).toEqual([])
})

test('zooming in and out moves the switch between People and Projects', async ({ page }, info) => {
  test.skip(info.project.name !== 'mac', 'scroll wheel')
  await page.goto(''); await button(page, 'Look around a sample network').click()
  await switchButton(page, 'Projects').click(); await page.waitForTimeout(1200)
  const box = (await page.locator('svg.map').boundingBox())!
  await page.mouse.move(box.width / 2, box.height / 2)
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, -300); await page.waitForTimeout(100) }
  await expect(switchButton(page, 'People')).toHaveAttribute('aria-pressed', 'true')
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 300); await page.waitForTimeout(100) }
  await expect(switchButton(page, 'Projects')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('svg.map text.circlename')).toHaveCount(5) // all five sample projects, "Office move" too
})
