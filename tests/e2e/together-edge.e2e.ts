/// <reference types="node" />
import { expect, test, type Page } from '@playwright/test'
import { emptyData } from '../data/fixtures'

// Made-up people and projects only.
test.use({ serviceWorkers: 'block' })

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const person = (id: number, name: string) => ({ id, name, circle: 'Test circle', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private' })
const proj = (id: number, name: string, start: string, end: string, description = '') => ({ id, name, description, start, end, source: 'typed', rawText: '', visibility: 'private' })
const member = (id: number, projectId: number, personId: number, role = '', skillIds: number[] = []) => ({ id, projectId, personId, role, skillIds, example: '', confirmedByUser: true })
const backup = (data: Record<string, unknown[]>) => ({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData, ...data } })) })

async function restore(page: Page, data: Record<string, unknown[]>) {
  await page.getByRole('button', { name: 'Menu' }).click()
  await button(page, 'Settings').click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles(backup(data))
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
}
async function start(page: Page, data: Record<string, unknown[]>) {
  await page.addInitScript(() => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString() })) })
  await page.goto('')
  await restore(page, data)
  await button(page, 'Map').click()
}
const toPerson = async (page: Page, name: string) => {
  await page.getByRole('button', { name: 'Menu' }).click(); await button(page, 'People').click()
  await button(page, new RegExp(`^${name}`)).click()
}
const layoutProblems = (page: Page) => page.evaluate(() => {
  const bad: string[] = []
  if (document.documentElement.scrollWidth > innerWidth) bad.push(`page is ${document.documentElement.scrollWidth} wide`)
  for (const e of document.querySelectorAll<HTMLElement>('main button')) {
    const r = e.getBoundingClientRect(), what = (e.textContent || '').slice(0, 30)
    if (r.width < 43.9 || r.height < 43.9) bad.push(`small: ${what} ${r.width}x${r.height}`)
    if (r.left < 0 || r.right > innerWidth + .5) bad.push(`off screen: ${what}`)
  }
  return bad
})

const LONG = 'Renovation of the Community Garden Shed and the Very Long Neighbourhood Path'
const UNBROKEN = 'Neighbourhoodgardenshedrenovationprojectwithoutanyspacesatall'
const skills = [{ id: 1, label: 'Carpentry', taxonomyRef: '', parentId: null }, { id: 2, label: 'Budgeting', taxonomyRef: '', parentId: null }]
const many = Array.from({ length: 14 }, (_, i) => proj(i + 3, `Project ${i + 1}`, '', `20${10 + i}-0${(i % 9) + 1}`))
const data = {
  people: [person(1, 'Ana Test'), person(2, 'Maximiliana Test-Example of the Very Long Family Name'), person(3, 'Ben Test')],
  projects: [proj(1, LONG, '2025-01', '2025-11', 'Fixing up the shed. '.repeat(20)), proj(2, UNBROKEN, '', ''), ...many],
  skills,
  projectMembers: [
    member(1, 1, 1, 'Coordinator of volunteers and materials for the whole project', [1, 2]), member(2, 1, 2, 'Helper', [1]), member(3, 2, 1), member(4, 2, 3, 'Helper'),
    ...many.map((p, i) => member(i + 5, p.id, 1, 'Helper')),
  ],
}

test('many projects with long names fit at 320 px; undated ones last', async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await start(page, data)
  await toPerson(page, 'Ana Test')
  await expect(page.locator('.profilecard .entry').filter({ hasText: LONG })).toBeVisible() // the newest of 16, first of the three shown
  await expect(page.locator('.profilecard .entry').filter({ hasText: /^Project 1(?!\d)/ })).toHaveCount(0) // an old one waits behind See all
  const bad: Record<string, string[]> = { profile: await layoutProblems(page) }
  await button(page, 'See all projects together').click()
  const rows = page.getByRole('listitem')
  await expect(rows).toHaveCount(16)
  await expect(rows.first()).toContainText('Skills used: Carpentry, Budgeting')
  await expect(rows.nth(1)).toContainText('Project 14')
  await expect(rows.last()).toContainText(UNBROKEN.slice(0, 10))
  bad.together = await layoutProblems(page)
  await page.screenshot({ path: info.outputPath('together.png'), fullPage: true })
  await rows.first().getByRole('button').click()
  await expect(page.getByRole('heading', { name: LONG })).toBeVisible()
  bad.project = await layoutProblems(page)
  // A long name that wraps starts at the left like the role under it, not centred.
  const name = button(page, /^Maximiliana/)
  if (await name.evaluate((e) => getComputedStyle(e).textAlign) !== 'left') bad.project.push('long member name is centred')
  await page.screenshot({ path: info.outputPath('project.png'), fullPage: true })
  await button(page, 'Projects together').click()
  await rows.last().getByRole('button').click()
  await expect(page.getByRole('heading', { name: UNBROKEN })).toBeVisible()
  bad.unbroken = await layoutProblems(page)
  expect(bad).toEqual({ profile: [], together: [], project: [], unbroken: [] })
})

test('dark mode: the new screens are readable', async ({ page }, info) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await start(page, data)
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark')
  await toPerson(page, 'Ana Test')
  await button(page, 'See all projects together').click()
  // WCAG contrast of the text against the first solid background behind it.
  const contrast = (sel: string) => page.locator(sel).first().evaluate((e) => {
    const rgb = (c: string) => { const x = document.createElement('canvas').getContext('2d')!; x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data] }
    let bg: number[] = [0, 0, 0, 0]
    for (let n: Element | null = e; n && bg[3] < 255; n = n.parentElement) bg = rgb(getComputedStyle(n).backgroundColor)
    const lum = (c: number[]) => { const [r, g, b] = c.slice(0, 3).map((v) => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }); return .2126 * r + .7152 * g + .0722 * b }
    const [a, b] = [lum(rgb(getComputedStyle(e).color)), lum(bg)].sort((x, y) => y - x)
    return Math.round(((a + .05) / (b + .05)) * 10) / 10
  })
  const light = async (sel: string) => (await contrast(sel)) >= 4.5 || `${sel}: ${await contrast(sel)}`
  expect(await light('main h1')).toBe(true)
  expect(await light('main li strong')).toBe(true)
  expect(await light('main li .soft')).toBe(true)
  await page.screenshot({ path: info.outputPath('together-dark.png'), fullPage: true })
  await page.getByRole('listitem').first().getByRole('button').click()
  expect(await light('main h1')).toBe(true)
  await page.screenshot({ path: info.outputPath('project-dark-pre.png'), fullPage: true })
  expect(await light('main .entry .soft')).toBe(true)
  expect(await light('main .entry button')).toBe(true)
  await page.screenshot({ path: info.outputPath('project-dark.png'), fullPage: true })
})

test('back after opening someone else from a project: their profile, then their own projects', async ({ page }) => {
  await start(page, data)
  await toPerson(page, 'Ana Test')
  await button(page, 'See all projects together').click()
  await page.getByRole('listitem').last().getByRole('button').click()
  await button(page, 'Ben Test').click()
  await expect(page.getByRole('heading', { name: 'Ben Test' })).toBeVisible()
  await button(page, 'See all projects together').click()
  await expect(page.getByRole('heading', { name: 'Projects with Ben Test' })).toBeVisible()
  await expect(page.getByRole('listitem')).toHaveCount(1)
  await button(page, 'Person').click()
  await expect(page.getByRole('heading', { name: 'Ben Test' })).toBeVisible()
  await button(page, 'People').click()
  await expect(page.getByRole('heading', { name: 'People' })).toBeVisible()
})

test('project gone in another tab: a calm message, and back still works', async ({ page, context }) => {
  await start(page, data)
  await toPerson(page, 'Ana Test')
  await button(page, 'See all projects together').click()
  const other = await context.newPage()
  await other.goto('')
  await restore(other, { ...data, projects: data.projects.filter((p) => p.id !== 1), projectMembers: data.projectMembers.filter((m) => m.projectId !== 1) })
  await page.getByRole('listitem').first().getByRole('button').click()
  await expect(page.getByRole('alert')).toHaveText('This project is no longer in the app.')
  await button(page, 'Projects together').click()
  await expect(page.getByRole('listitem')).toHaveCount(15)
})

test('person gone in another tab: their project still opens without them; back says they are gone', async ({ page, context }) => {
  await start(page, data)
  await toPerson(page, 'Ana Test')
  await button(page, 'See all projects together').click()
  const other = await context.newPage()
  await other.goto('')
  await restore(other, { ...data, people: data.people.filter((p) => p.id !== 1), projectMembers: data.projectMembers.filter((m) => m.personId !== 1) })
  await page.getByRole('listitem').first().getByRole('button').click()
  await expect(page.getByRole('heading', { name: LONG })).toBeVisible()
  await expect(button(page, 'Ana Test')).toHaveCount(0)
  await expect(button(page, /^Maximiliana/)).toBeVisible()
  await button(page, 'Projects together').click()
  await expect(page.getByRole('alert')).toHaveText(/no longer in the app/)
  await button(page, 'Person').click()
  await expect(page.getByRole('alert')).toHaveText(/no longer in the app/)
})
