import { expect, test, type Page } from '@playwright/test'

// The map grouped by project. Made-up people and projects only; nothing is sent anywhere.
test.use({ serviceWorkers: 'block' })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const first = ['Ada', 'Bo', 'Cy', 'Di', 'Ed', 'Flo', 'Gil', 'Hal', 'Ivy', 'Jo', 'Kit', 'Lu', 'Mo']
const last = ['Example', 'Sample', 'Madeup', 'Test', 'Fiction', 'Placeholder']
const orgs = ['North School', 'River Lab', 'Hill College', 'Coast Office', 'Lake Studio']
const person = (id: number) => ({ id, name: `${first[id % first.length]} ${last[Math.floor(id / first.length) % last.length]}${id >= 78 ? '' : ''}`, circle: orgs[id % orgs.length], relationshipType: 'work', contactFrequency: 'rarely', lastContact: id % 9 === 0 ? '2020-01-01' : '2026-10-04', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private' })
const projects = Array.from({ length: 16 }, (_, i) => ({ id: i + 1, name: `Project ${String.fromCharCode(65 + i)}`, description: '', start: `${2019 + Math.floor(i / 2)}-${i % 2 ? '09' : '02'}-01`, end: '', source: 'typed', rawText: '', visibility: 'private' }))
// 78 people: everyone in one project; 12 of them in two, 8 in three or more (one in six).
const members: object[] = []
let m = 0
const join = (projectId: number, personId: number) => members.push({ id: ++m, projectId, personId, role: '', example: '', skillIds: [], confirmedByUser: true })
for (let id = 1; id <= 78; id++) join((id % 16) + 1, id)
for (let id = 1; id <= 12; id++) join(((id + 5) % 16) + 1, id)
for (let id = 13; id <= 20; id++) { join(((id + 3) % 16) + 1, id); join(((id + 8) % 16) + 1, id); if (id === 13) [1, 2, 3].forEach((p) => join(p, id)) }
const big = { people: Array.from({ length: 78 }, (_, i) => person(i + 1)), projects, projectMembers: members, skills: [], personSkills: [], connections: [{ id: 1, personA: 13, personB: 40 }, { id: 2, personA: 13, personB: 41 }], tasks: [], taskMatches: [], asks: [], offers: [], nudges: [] }

async function start(page: Page, data: object, theme = 'dark') {
  await page.addInitScript((theme) => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString(), insightsOff: true, nudgeFrom: '2999-01-01', lastReview: '2999-01-01', theme })) }, theme)
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click()
}
/** Visible names on the map, as boxes. */
const names = (page: Page) => page.evaluate(() => [...document.querySelectorAll('svg.map text.name:not(.gone)')].map((e) => { const r = e.getBoundingClientRect(); return { text: e.textContent ?? '', x: r.x, y: r.y, w: r.width, h: r.height } }).filter((b) => b.w > 0))
const overlaps = (boxes: { x: number; y: number; w: number; h: number; text: string }[]) => boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.x < b.x + b.w - 1 && b.x < a.x + a.w - 1 && a.y < b.y + b.h - 1 && b.y < a.y + a.h - 1).map((b) => `${a.text} / ${b.text}`))

for (const theme of ['dark', 'light']) test(`16 projects with 78 people, ${theme}: project circles, at most five repeat partners named, no names on top of each other`, async ({ page }) => {
  await start(page, big, theme)
  await button(page, 'Projects').click()
  await expect(button(page, 'Projects')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText(/^13 projects$|^\d+ projects$/).first()).toBeVisible()
  await expect(page.locator('svg.map text.circlename', { hasText: 'Earlier projects' })).toHaveCount(1) // 12 newest, then the rest together
  await expect(page.locator('svg.map text.circlename')).toHaveCount(13)
  await page.waitForTimeout(2500) // the map settles
  const shown = await names(page)
  const repeat = await page.evaluate(() => [...document.querySelectorAll('svg.map g.dot3d:not(.bridge) text.initial')].filter((e) => /^\d+$/.test(e.textContent ?? '')).length)
  expect(repeat).toBe(20) // 12 with "2", 8 with 3 or more
  const named = shown.filter((b) => first.includes(b.text))
  expect(named.length).toBeLessThanOrEqual(5)
  expect(overlaps(shown)).toEqual([])
  await page.screenshot({ path: test.info().outputPath(`projects-${theme}.png`) })
  // Tapping someone: their projects, said in words
  const cy = page.locator('svg.map g[data-id="p13"]')
  await expect(cy).toHaveAttribute('aria-label', /, 5 projects together$/)
  await cy.focus(); await page.keyboard.press('Enter')
  const card = page.locator('section.sheet.profile')
  await expect(card).toContainText('5 projects together')
  await expect(card.locator('.together li')).toHaveCount(5)
})

test('the circles view stays as it was; the choice is remembered; dragging in the project view changes nothing', async ({ page }) => {
  await start(page, big)
  const circleNames = async () => { await expect(page.locator('svg.map text.circlename')).toHaveCount(orgs.length); return page.locator('svg.map text.circlename').allTextContents() }
  expect((await circleNames()).map((n) => n.replace(/ \d+$/, '')).sort()).toEqual([...orgs].sort())
  await button(page, 'Projects').click()
  await page.reload()
  await expect(button(page, 'Projects')).toHaveAttribute('aria-pressed', 'true')
  const dot = page.locator('svg.map g[data-id="p1"]'), box = (await dot.boundingBox())!
  const target = (await page.locator('svg.map circle.hull').nth(3).boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down()
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 8 }); await page.mouse.up()
  await page.waitForTimeout(300); await expect(page.locator('.toast')).toHaveCount(0) // no "moved to" message, nothing changed
  await button(page, 'Circles').click()
  expect((await circleNames()).map((n) => n.replace(/ \d+$/, '')).sort()).toEqual([...orgs].sort())
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await button(page, new RegExp(`^${big.people[0].name}`)).click()
  await expect(page.getByText(orgs[1], { exact: false }).first()).toBeVisible() // still in their circle
})

test('People: "Most projects together" puts repeat partners first, with the number on each row', async ({ page }) => {
  await start(page, big)
  await button(page, 'Menu').click(); await button(page, 'People').click()
  await page.getByLabel('Order').selectOption('projects')
  const rows = page.locator('ul.people li')
  await expect(rows.first()).toContainText(big.people[12].name)
  await expect(rows.first()).toContainText('5 projects together')
  await expect(rows.nth(1)).toContainText('3 projects together')
  await expect(rows.last()).toContainText('1 project together')
})
