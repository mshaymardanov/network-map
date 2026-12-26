/// <reference types="node" />
import { expect, test, type Page } from '@playwright/test'
import { emptyData } from '../data/fixtures'

// Made-up people only.
test.use({ serviceWorkers: 'block' })

type P = { name: string; circle?: string; [k: string]: unknown }
const people = (list: P[]) => list.map((p, i) => ({ id: i + 1, circle: '', relationshipType: 'work', contactFrequency: 'rarely', lastContact: '', tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...p }))
const many = (n: number, circles: number) => people(Array.from({ length: n }, (_, i) => ({ name: `Test${i} Person${i}`, circle: circles ? `Group ${i % circles}` : '' })))
const chain = (n: number) => Array.from({ length: n - 1 }, (_, i) => ({ id: i + 1, personA: i + 1, personB: i + 2 }))

const map = (page: Page) => page.getByRole('group', { name: 'Map of your people' })
const toPeople = async (page: Page) => { await page.getByRole('button', { name: 'Menu' }).click(); await page.getByRole('button', { name: 'People', exact: true }).click() }
/** Restores a backup with this data and goes to the map. */
async function start(page: Page, data: Record<string, unknown[]>) {
  await page.addInitScript(() => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify({ lastBackup: new Date().toISOString() })) })
  await page.goto('')
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.getByRole('button', { name: 'Settings' }).click()
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData, ...data } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await page.getByRole('button', { name: 'Map', exact: true }).click()
  await expect(page.getByText(`${data.people.length === 1 ? '1 person' : `${data.people.length} people`} saved`)).toBeAttached()
  await page.waitForTimeout(1300) // people float to their place
}
/** Where each dot is drawn, without its glow. */
const balls = (page: Page) => page.evaluate(() => [...document.querySelectorAll('svg.map .dot3d[role=button]:not([data-id=me])')].map((g) => {
  const r = g.querySelector(':scope > circle.ball')!.getBoundingClientRect()
  return { name: g.getAttribute('aria-label')!, x: r.x + r.width / 2, y: r.y + r.height / 2, r: r.width / 2 }
}))
const ball = async (page: Page, name: string) => (await balls(page)).find((b) => b.name.startsWith(name))!
const allOnScreen = async (page: Page) => {
  const { width, height } = page.viewportSize()!
  return (await balls(page)).filter((b) => b.x - b.r < 0 || b.x + b.r > width || b.y - b.r < 0 || b.y + b.r > height).map((b) => b.name)
}
/** Buttons and fields that are too small, cut off, or make the page scroll sideways. */
const layoutProblems = (page: Page) => page.evaluate(() => {
  const bad: string[] = []
  if (document.documentElement.scrollWidth > innerWidth) bad.push(`page is ${document.documentElement.scrollWidth} wide`)
  for (const e of document.querySelectorAll<HTMLElement>('button, select, textarea, a[href], input:not([type=file])')) {
    if (e.closest('label.box')) continue // has its own test below
    if (!e.getClientRects().length) continue // not shown at all (display:none), so not a tap target
    if (e.closest('details:not([open]) > :not(summary)')) continue // folded away in a closed "More about", so not a tap target
    const r = (e.closest('label.tick') ?? e).getBoundingClientRect(), what = `${e.getAttribute('aria-label') || e.textContent || e.tagName}`.slice(0, 40) // a tick box is tapped anywhere on its label row
    if (r.width < 43.9 || r.height < 43.9) bad.push(`small: ${what} ${r.width}x${r.height}`)
    if (r.left < 0 || r.right > innerWidth + .5) bad.push(`off screen: ${what}`)
    const scrolls = e.closest<HTMLElement>('.sheet'), reachable = !!scrolls && scrolls.scrollHeight > scrolls.clientHeight // the long profile panel scrolls inside
    if (document.querySelector('.home') && !reachable && (r.top < 0 || r.bottom > innerHeight)) bad.push(`cut off: ${what}`)
  }
  return bad
})
/** A spot of empty sky: no circle, nobody within a tap's reach, no button or card on top. */
const emptySpot = (page: Page) => page.evaluate(() => {
  const svg = document.querySelector('svg.map')!, dots = [...svg.querySelectorAll('.dot3d circle.ball')].map((b) => { const q = b.getBoundingClientRect(); return [q.x + q.width / 2, q.y + q.height / 2] })
  for (let y = 70; y < innerHeight - 90; y += 10) for (let x = 6; x < innerWidth; x += 10) if (document.elementFromPoint(x, y) === svg && dots.every((d) => Math.hypot(d[0] - x, d[1] - y) > 30)) return [x, y] as const
  throw new Error('no empty sky')
})
const failWrites = (page: Page) => page.evaluate(() => { for (const m of ['add', 'put'] as const) IDBObjectStore.prototype[m] = () => { throw new DOMException('full', 'QuotaExceededError') } })

for (const [n, circles] of [[50, 5], [51, 5], [200, 25]] as const) test(`${n} people in ${circles} circles: everyone drawn, on screen, apart and smooth`, async ({ page }, info) => {
  await start(page, { people: many(n, circles) })
  expect(await balls(page)).toHaveLength(n) // every person is their own dot, at any size of map
  await page.screenshot({ path: info.outputPath('map.png') })
  const fps = await page.evaluate(() => new Promise<number>((done) => { let c = 0; const t0 = performance.now(); const f = (t: number) => { c++; t - t0 > 1500 ? done(c / 1.5) : requestAnimationFrame(f) }; requestAnimationFrame(f) }))
  const all = await balls(page)
  const over = all.flatMap((a, i) => all.slice(i + 1).filter((b) => Math.hypot(a.x - b.x, a.y - b.y) < (a.r + b.r) * .8).map((b) => `${a.name} / ${b.name}`))
  // 200 people on a phone or tablet: the map pans instead of shrinking past half size, so only the laptop shows everyone.
  if (n < 200 || info.project.name === 'mac') expect(await allOnScreen(page)).toEqual([])
  // Speed is only measured in the separate run (`SPEED=1`, one test at a time): other tests running at once slow it down.
  // The test version of Safari draws without the graphics chip, so only the Mac number means anything.
  if (info.project.name === 'mac' && process.env.SPEED) expect(fps).toBeGreaterThan(25)
  expect(over).toEqual([])
})

test('a project with 30 people and people without a circle', async ({ page }, info) => {
  await start(page, {
    people: people([...Array.from({ length: 30 }, (_, i) => ({ name: `Test${i} Crew`, circle: 'Crew' })), { name: 'Solo Test' }, { name: 'Lone Test', circle: 'Alone' }, { name: 'Upper Test', circle: 'CHOIR' }, { name: 'Lower Test', circle: 'choir' }]),
    projects: [{ id: 1, name: 'Big day', description: '', start: '', end: '', source: 'typed', rawText: '', visibility: 'private' }],
    projectMembers: Array.from({ length: 30 }, (_, i) => ({ id: i + 1, projectId: 1, personId: i + 1, role: '', skillIds: [], example: '', confirmedByUser: true })),
  })
  await page.screenshot({ path: info.outputPath('map.png') })
  expect(await balls(page)).toHaveLength(34)
  expect(await allOnScreen(page)).toEqual([])
  await expect(map(page).getByRole('button', { name: /circle of/ })).toHaveCount(2) // CHOIR and choir are one; one person alone is no circle
  await expect(map(page).getByRole('button', { name: 'CHOIR, circle of 2 people' })).toHaveCount(1)
})

test('tapping next to a ball opens it, tapping the background closes it', async ({ page }) => {
  await start(page, { people: people([{ name: 'Ana Test' }, { name: 'Bo Test' }]) })
  const b = await ball(page, 'Ana Test')
  await page.mouse.click(b.x + b.r + 9, b.y)
  const card = page.getByRole('region', { name: 'Ana Test' })
  await expect(card).toBeVisible()
  await page.mouse.click(...await emptySpot(page)) // the top middle holds the switch
  await expect(card).toBeHidden()
})

test('two fingers zoom in, and do not open anyone', async ({ page }) => {
  await start(page, { people: many(12, 3) })
  const gap = async () => { const [a, b] = [await ball(page, 'Test0'), await ball(page, 'Test1 ')]; return Math.hypot(a.x - b.x, a.y - b.y) }
  const before = await gap(), mid = await ball(page, 'Test0')
  await page.evaluate(({ x, y }) => {
    const svg = document.querySelector('svg.map')!
    svg.setPointerCapture = () => {} // made-up fingers cannot be captured
    const send = (type: string, pointerId: number, dx: number) => svg.dispatchEvent(new PointerEvent(type, { pointerId, clientX: x + dx, clientY: y, bubbles: true, pointerType: 'touch' }))
    send('pointerdown', 1, -20); send('pointerdown', 2, 20)
    for (let i = 1; i <= 10; i++) { send('pointermove', 1, -20 - 2 * i); send('pointermove', 2, 20 + 2 * i) }
    send('pointerup', 1, -40); send('pointerup', 2, 40)
  }, mid)
  await page.waitForTimeout(300)
  expect(await gap()).toBeGreaterThan(before * 1.5)
  await expect(page.getByRole('button', { name: 'Close' })).toBeHidden()
  await expect(page.getByRole('group', { name: 'Show on the map' }).getByRole('button', { name: 'People' })).toHaveAttribute('aria-pressed', 'true') // the switch follows the zoom
})

test('zooming out never zooms in, also with 200 people', async ({ page }, info) => {
  test.skip(info.project.name !== 'mac', 'scroll wheel')
  await page.setViewportSize({ width: 320, height: 568 })
  await start(page, { people: many(200, 25) })
  const spread = async () => { const all = await balls(page); return Math.max(...all.map((b) => b.x)) - Math.min(...all.map((b) => b.x)) }
  const before = await spread()
  await page.mouse.move(160, 280)
  await page.mouse.wheel(0, 40)
  await page.waitForTimeout(300)
  expect(await spread()).toBeLessThan(before + 6)
})

const covered = async (page: Page, name: string) => {
  const b = await ball(page, name)
  return page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('.sheet'), b)
}
test('the chosen person is not hidden behind their card', async ({ page }, info) => {
  await start(page, { people: many(30, 5), connections: chain(30) })
  const hidden: string[] = []
  for (let i = 0; i < 30; i += 3) {
    await map(page).getByRole('button', { name: `Test${i} Person${i}, Work` }).focus()
    await page.keyboard.press('Enter')
    await page.waitForTimeout(800)
    if (await covered(page, `Test${i} Person${i},`)) { hidden.push(`Test${i}`); await page.screenshot({ path: info.outputPath(`hidden${i}.png`) }) }
  }
  expect(hidden).toEqual([])
})
for (const [from, to] of [[[390, 844], [844, 390]], [[844, 390], [390, 844]]] as const) test(`turning the phone to ${to.join('x')} with a card open keeps the person in sight`, async ({ page }, info) => {
  await page.setViewportSize({ width: from[0], height: from[1] })
  await start(page, { people: many(30, 5), connections: chain(30) })
  const hidden: string[] = []
  for (let i = 0; i < 30; i += 5) {
    await page.setViewportSize({ width: from[0], height: from[1] })
    await map(page).getByRole('button', { name: `Test${i} Person${i}, Work` }).focus()
    await page.keyboard.press('Enter')
    await page.waitForTimeout(300)
    await page.setViewportSize({ width: to[0], height: to[1] })
    await page.waitForTimeout(900)
    if (await covered(page, `Test${i} Person${i},`)) hidden.push(`Test${i}`)
    if (!i) await page.screenshot({ path: info.outputPath('turned.png') })
  }
  expect(hidden).toEqual([])
})

for (const [width, height] of [[320, 568], [844, 390], [667, 375]]) test(`cards fit ${width}x${height}`, async ({ page }, info) => {
  await page.setViewportSize({ width, height })
  await start(page, { people: people([{ name: 'Maximiliana Test-Example of the Very Long Family Name', circle: 'The neighbourhood gardening club' }, { name: 'Bo Test', circle: 'The neighbourhood gardening club' }]) })
  const bad: Record<string, string[]> = {}
  if (!await page.getByRole('button', { name: 'What you see' }).isVisible()) await page.getByRole('button', { name: 'Menu' }).click() // under 700 px it is in the menu
  await page.getByRole('button', { name: 'What you see' }).click(); await page.waitForTimeout(500)
  await page.screenshot({ path: info.outputPath('legend.png') })
  bad.legend = await layoutProblems(page)
  await page.keyboard.press('Tab')
  await page.reload(); await page.waitForTimeout(1300)
  for (const name of [/Maximiliana/, /circle of/]) {
    await map(page).getByRole('button', { name }).focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(500)
    await page.screenshot({ path: info.outputPath(`${String(name).length}.png`) })
    bad[String(name)] = await layoutProblems(page)
  }
  expect(bad).toEqual({ legend: [], '/Maximiliana/': [], '/circle of/': [] })
})

for (const [kind, name] of [['long', 'Maximiliana Test-Example of the Very Long Family Name'], ['unbroken', 'Maximilianatestexampleoftheverylongfamilynamewithoutspaces']]) test(`profile and form with a ${kind} name at 320 px`, async ({ page }, info) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await start(page, {
    people: people([{ name, circle: name, contacts: [{ kind: 'email', value: `${name.replace(/ /g, '')}@example.com` }] }, { name: `${name}2`, circle: name }]),
    connections: chain(2), skills: [{ id: 1, label: name, taxonomyRef: '', parentId: null }], personSkills: [{ id: 1, personId: 1, skillId: 1, level: 3, example: name, confirmedByUser: true }],
  })
  await toPeople(page)
  const bad: Record<string, string[]> = { list: await layoutProblems(page) }
  await page.getByRole('listitem').first().getByRole('button').click()
  await expect(page.getByRole('heading', { name: 'Good at' })).toBeVisible()
  await page.getByText(/^More about /).click() // everything on the page, also what is folded away
  bad.profile = await layoutProblems(page)
  await page.screenshot({ path: info.outputPath('profile.png'), fullPage: true })
  await page.getByRole('button', { name: 'Edit' }).click()
  bad.form = await layoutProblems(page)
  await page.screenshot({ path: info.outputPath('form.png'), fullPage: true })
  expect(bad).toEqual({ list: [], profile: [], form: [] })
})

test('the tick next to a skill is at least 44 px wide', async ({ page }) => {
  await openEdit(page, { name: 'Ana Test' })
  await page.getByRole('button', { name: '+ Add a skill' }).click()
  expect((await page.locator('label.box').boundingBox())!.width).toBeGreaterThanOrEqual(43.9)
})
test('a screen reader can open a person', async ({ page }) => {
  await start(page, { people: people([{ name: 'Ana Test' }]) })
  // Screen readers press a button with a click that has no finger or mouse behind it.
  await map(page).getByRole('button', { name: 'Ana Test, Work' }).dispatchEvent('click')
  await expect(page.getByRole('region', { name: 'Ana Test' })).toBeVisible({ timeout: 2000 })
})
test('keyboard focus is kept when a circle opens', async ({ page }) => {
  await start(page, { people: many(51, 5) })
  await map(page).getByRole('button', { name: /Group 2, circle/ }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: 'Group 2' })).toBeVisible()
  expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY')
})

test('less motion: nothing drifts', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await start(page, { people: many(60, 6) })
  const still = async () => (await balls(page)).map((b) => ({ ...b, x: Math.round(b.x * 10), y: Math.round(b.y * 10), r: Math.round(b.r * 10) })) // to 0.1 px: WebKit's rounding is not drift
  const before = await still()
  await page.waitForTimeout(700)
  expect(await still()).toEqual(before)
})

test('a failed save keeps everything typed, and a second try saves once', async ({ page }) => {
  await start(page, { people: people([{ name: 'Ana Test' }]) })
  await toPeople(page)
  await page.getByRole('button', { name: 'Add a person' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Bo Test')
  await page.getByLabel('Notes').fill('Plays chess')
  await page.evaluate(() => { const w = window as any; w.realAdd = IDBObjectStore.prototype.add; IDBObjectStore.prototype.add = () => { throw new DOMException('full', 'QuotaExceededError') } })
  const save = page.getByRole('button', { name: 'Save', exact: true })
  await save.click()
  await expect(page.getByText('That did not work')).toBeVisible()
  await expect(page.getByLabel('Notes')).toHaveValue('Plays chess')
  await page.evaluate(() => { IDBObjectStore.prototype.add = (window as any).realAdd })
  await save.dblclick()
  await expect(page.getByRole('heading', { name: 'Bo Test' })).toBeVisible()
  await page.getByText('More about Bo').click()
  await expect(page.getByText('Plays chess')).toBeVisible()
  await page.getByRole('button', { name: 'People', exact: true }).click()
  await expect(page.getByRole('listitem')).toHaveCount(2)
})
test('a failed delete keeps the person', async ({ page }) => {
  await start(page, { people: people([{ name: 'Ana Test' }]) })
  await toPeople(page)
  await page.getByRole('button', { name: /Ana Test/ }).click()
  await page.getByText('More about Ana').click()
  await page.getByRole('button', { name: 'Edit' }).click()
  await page.evaluate(() => { IDBObjectStore.prototype.delete = () => { throw new DOMException('x', 'UnknownError') } })
  const said: string[] = []
  page.on('dialog', (d) => { said.push(d.message()); d.accept() })
  await page.getByRole('button', { name: 'Delete this person' }).click()
  await expect.poll(() => said.length).toBe(2)
  expect(said[1]).toContain('Nothing was changed')
  await page.reload()
  await expect(page.getByText('1 person saved')).toBeAttached()
})
const openEdit = async (page: Page, person: P) => {
  await start(page, { people: people([person]) })
  await toPeople(page)
  await page.getByRole('button', { name: new RegExp(person.name) }).click()
  await page.getByText(/^More about /).click()
  await page.getByRole('button', { name: 'Edit' }).click()
}
test('Cancel asks before throwing away changes to a person', async ({ page }) => {
  await openEdit(page, { name: 'Ana Test' })
  await page.getByLabel('Notes').fill('A long note')
  let asked = false
  page.on('dialog', (d) => { asked = true; d.dismiss() })
  await page.getByRole('button', { name: 'Cancel' }).click()
  await page.waitForTimeout(300)
  expect(asked).toBe(true)
})
test('an example without a skill name is not dropped silently', async ({ page }) => {
  await openEdit(page, { name: 'Ana Test' })
  await page.getByRole('button', { name: '+ Add a skill' }).click()
  await page.getByLabel('Example for this skill').fill('Fixed the boat engine')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await page.waitForTimeout(500)
  expect(await page.getByText('Fixed the boat engine').count() + await page.getByLabel('Example for this skill').count()).toBe(1)
})
test('changing the kind of a contact detail changes its name', async ({ page }) => {
  await openEdit(page, { name: 'Ana Test', contacts: [{ kind: 'link', value: 'https://example.com', label: 'LinkedIn' }] })
  await page.getByLabel('Kind of contact detail').selectOption('phone')
  await page.getByLabel('Phone', { exact: true }).fill('+358000000000')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Call', exact: true })).toHaveAttribute('href', 'tel:+358000000000', { timeout: 2000 })
  await page.getByText('More about Ana').click()
  await expect(page.locator('.contacts').getByRole('link')).toHaveText('Phone: +358000000000')
})
test('someone deleted in another tab: editing says so and brings nothing back', async ({ page, context }) => {
  await openEdit(page, { name: 'Ana Test' })
  const other = await context.newPage()
  other.on('dialog', (d) => d.accept())
  await other.goto('')
  await toPeople(other)
  await other.getByRole('button', { name: /Ana Test/ }).click()
  await other.getByText('More about Ana').click()
  await other.getByRole('button', { name: 'Edit' }).click()
  await other.getByRole('button', { name: 'Delete this person' }).click()
  await expect(other.getByText('Person deleted.')).toBeVisible()
  await page.getByLabel('Notes').fill('Still here')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText('That did not work')).toBeVisible()
  await expect(page.getByLabel('Notes')).toHaveValue('Still here')
  await other.reload()
  await expect(other.getByText('Your map will grow here')).toBeVisible()
})
test('opening someone deleted in another tab does not blame the storage', async ({ page, context }) => {
  await start(page, { people: people([{ name: 'Ana Test' }]) })
  await toPeople(page)
  const other = await context.newPage()
  other.on('dialog', (d) => d.accept())
  await other.goto('')
  await other.getByRole('button', { name: 'Menu' }).click()
  await other.getByRole('button', { name: 'Settings' }).click()
  await other.getByRole('button', { name: 'Delete all people and projects' }).click(); await other.getByRole('button', { name: 'Delete everything' }).click()
  await expect(other.getByText('are deleted')).toBeVisible()
  await page.getByRole('button', { name: /Ana Test/ }).click()
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.getByRole('alert')).not.toContainText('cannot open its storage', { timeout: 1000 })
})
test('a relationship that could not be saved is not shown as saved', async ({ page }) => {
  await start(page, { people: people([{ name: 'Ana Test' }]) })
  await map(page).getByRole('button', { name: /Ana Test/ }).focus()
  await page.keyboard.press('Enter')
  await page.getByText('More about Ana').click()
  await failWrites(page)
  page.on('dialog', (d) => d.accept())
  await page.getByLabel('Relationship').selectOption('friends')
  await page.waitForTimeout(400)
  await expect(page.getByLabel('Relationship')).toHaveValue('work', { timeout: 1000 })
})
test.describe('just after midnight in Helsinki', () => {
  test.use({ timezoneId: 'Europe/Helsinki' })
  test('today can be chosen as last contact', async ({ page }) => {
    await page.clock.setFixedTime(new Date('2026-06-09T22:30:00Z'))
    await page.goto('')
    await toPeople(page)
    await page.getByRole('button', { name: 'Add a person' }).click()
    await page.getByLabel('Name', { exact: true }).fill('Ana Test')
    await page.getByLabel('Last in touch').fill('2026-06-10')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Ana Test' })).toBeVisible({ timeout: 2000 })
  })
})

test('Stop and leaving while Claude suggests skills', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('network-map-settings', JSON.stringify({ apiKey: 'test-key' })))
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  let calls = 0
  await page.route('https://api.anthropic.com/**', (route) => { // never answers
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } })
    calls++
  })
  await page.goto('')
  await toPeople(page)
  await page.getByRole('button', { name: 'Add a person' }).click()
  await page.getByLabel('What do people come to them for?').fill('Money things')
  await page.getByRole('button', { name: 'Suggest skills' }).click()
  await expect.poll(() => calls).toBe(1)
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(page.getByLabel('What do people come to them for?')).toHaveValue('Money things')
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: 'Suggest skills' }).click()
  await expect.poll(() => calls).toBe(2)
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'People', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'People' })).toBeVisible()
  expect(errors).toEqual([])
})
