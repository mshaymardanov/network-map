/// <reference types="node" />
import { expect, test, type Page, type Route } from '@playwright/test'
import { openPeople } from './open-people'
import { emptyData } from '../data/fixtures'

// Milestone 14: four tie ratings, reach, influence, "working on". Made-up people only. Claude is never contacted: every test replaces it.
test.use({ serviceWorkers: 'block' })

const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const person = (id: number, name: string, more = {}) => ({ id, name, circle: 'Alpha', relationshipType: 'work', contactFrequency: 'monthly', lastContact: daysAgo(10), tie: 'weak', contacts: [], supportTypes: [], careerResources: [], notes: '', visibility: 'private', ...more })
const skill = (id: number, label: string) => ({ id, label, taxonomyRef: '', parentId: null })
const task = (skillIds: number[]) => ({ id: 1, description: 'Plan a book fair', date: '2026-01-01', status: 'open', kind: 'practical', skillIds, similar: [] })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' })
const menu = async (page: Page, name: string) => { await button(page, 'Menu').click(); await button(page, name).click() }
const radio = (page: Page, side: string, n: number) => page.getByRole('radio', { name: `${side}: ${n} of 5` })
/** Edit is at the end of the closed "More about" on the profile. */
const edit = async (page: Page) => { await page.getByText(/^More about /).click(); await button(page, 'Edit').click() }
const sides = ['Time together', 'How close you feel', 'Trust and sharing', 'Helping each other']

async function start(page: Page, data: Record<string, unknown[]>, apiKey = '') {
  await page.addInitScript((s) => { if (!localStorage.getItem('network-map-settings')) localStorage.setItem('network-map-settings', JSON.stringify(s)) }, { apiKey, lastBackup: new Date().toISOString() })
  await page.goto('')
  await menu(page, 'Settings')
  page.once('dialog', (d) => d.accept())
  await page.getByLabel('Restore a backup').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'network-map', version: 1, data: { ...emptyData, ...data } })) })
  await expect(page.getByText('Everything from the backup is back.')).toBeVisible()
  await button(page, 'Map').click()
}
const openPerson = async (page: Page, name: string) => { await page.goto(''); await menu(page, 'People'); await page.getByRole('button', { name: new RegExp(`^${name}`) }).click(); await expect(page.getByRole('heading', { name })).toBeVisible() }
const stored = (page: Page, name: string) => page.evaluate(async (name) => {
  const db = await new Promise<IDBDatabase>((ok) => { const r = indexedDB.open('network-map'); r.onsuccess = () => ok(r.result) })
  try { return await new Promise<any>((ok) => { const r = db.transaction('people').objectStore('people').getAll(); r.onsuccess = () => ok(r.result.find((p: any) => p.name === name)) }) } finally { db.close() }
}, name)
/** Distance on screen from You to a person's ball. */
const distance = async (page: Page, name: string) => {
  const map = page.getByRole('group', { name: 'Map of your people' })
  const c = async (l: ReturnType<Page['locator']>) => { const b = (await l.locator('circle.ball').boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] }
  const [mx, my] = await c(page.locator('svg.map [data-id=me]')), [x, y] = await c(map.getByRole('button', { name: new RegExp(`^${name}, `) }))
  return Math.hypot(x - mx, y - my)
}
const radius = (page: Page, name: string) => page.getByRole('group', { name: 'Map of your people' }).getByRole('button', { name: new RegExp(`^${name}, `) }).locator('circle.ball').evaluate((c) => +c.getAttribute('r')!)
const layoutProblems = (page: Page) => page.evaluate(() => {
  const bad: string[] = []
  if (document.documentElement.scrollWidth > innerWidth) bad.push(`page is ${document.documentElement.scrollWidth} wide`)
  for (const e of document.querySelectorAll<HTMLElement>('button, select, textarea, input:not([type=checkbox]):not([type=file]), label.tick, summary')) {
    if (!e.checkVisibility()) continue
    const r = e.getBoundingClientRect(), what = `${e.getAttribute('aria-label') || e.textContent || e.tagName}`.slice(0, 40)
    if (r.width < 43.9 || r.height < 43.9) bad.push(`small: ${what} ${r.width}x${r.height}`)
    if (r.left < 0 || r.right > innerWidth + .5) bad.push(`off screen: ${what}`)
  }
  return bad
})
/** One canned Claude answer per request; collects what was sent. */
async function claude(page: Page, answer: unknown) {
  const sent: string[] = []
  await page.route('https://api.anthropic.com/**', (route: Route) => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    sent.push(route.request().postData() ?? '')
    const body = [
      ['message_start', { message: { id: 'm', type: 'message', role: 'assistant', model: 'x', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } }],
      ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }], ['content_block_delta', { index: 0, delta: { type: 'text_delta', text: JSON.stringify(answer) } }], ['content_block_stop', { index: 0 }],
      ['message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 2 } }], ['message_stop', {}],
    ].map(([type, d]) => `event: ${type}\ndata: ${JSON.stringify({ type, ...(d as object) })}\n\n`).join('')
    return route.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/event-stream' }, body }).catch(() => {})
  })
  return sent
}

const NEED = 'Zebra quilt workshop next autumn'
const peers = [person(1, 'Ana Test'), person(2, 'Bea Test'), person(3, 'Cal Test'), person(4, 'Dan Test', { circle: 'Beta' })]

test('rating all four sides and saving changes closeness, the tie label and the distance on the map', async ({ page }) => {
  await start(page, { people: peers })
  await openPerson(page, 'Ana Test')
  await page.getByText('More about Ana').click()
  await expect(page.getByText(/Weak tie · Overall 2\.0 of 5/)).toBeVisible()
  await button(page, 'Edit').click()
  await expect(radio(page, 'Time together', 2)).toHaveAttribute('aria-checked', 'true') // weak starts at 2, 2, 2, 2
  for (const s of sides) await radio(page, s, 5).click()
  await button(page, 'Save').click()
  await page.getByText('More about Ana').click()
  await expect(page.getByText(/Strong tie · Overall 5\.0 of 5/)).toBeVisible()
  await expect(page.getByRole('img', { name: /Time together: 5 of 5.*Overall 5\.0 of 5/ })).toBeVisible()
  expect(await stored(page, 'Ana Test')).toMatchObject({ tie: 'strong', closeness: 5, tieSides: { time: 5, emotion: 5, trust: 5, help: 5 } })
  await page.goto('')
  await page.waitForTimeout(1500)
  expect(await distance(page, 'Ana Test')).toBeLessThan(Math.min(await distance(page, 'Bea Test'), await distance(page, 'Cal Test')) - 5) // nearer than the weak ones in its circle

  // And back down: 3.25 is below 3.5, so weak again.
  await openPerson(page, 'Ana Test'); await edit(page)
  for (const [s, n] of [['Time together', 4], ['How close you feel', 3], ['Trust and sharing', 3], ['Helping each other', 3]] as const) await radio(page, s, n).click()
  await button(page, 'Save').click()
  await page.getByText('More about Ana').click()
  await expect(page.getByText(/Weak tie · Overall 3\.3 of 5/)).toBeVisible()
})

test('dot sizes follow the tie: strong bigger, not in touch for a year smaller and outlined; influence changes nothing', async ({ page }) => {
  await start(page, { people: [person(1, 'Ana Test', { influence: 5 }), person(2, 'Bea Test', { influence: 1 }), person(3, 'Cal Test', { tie: 'strong' }), person(4, 'Dan Test', { lastContact: '2020-01-01' })] })
  await page.waitForTimeout(800)
  const weak = await radius(page, 'Bea Test')
  expect((await radius(page, 'Ana Test')) / weak).toBeCloseTo(1, 3) // influence no longer changes the size
  expect((await radius(page, 'Cal Test')) / weak).toBeCloseTo(10 / 7.5, 2)
  expect((await radius(page, 'Dan Test')) / weak).toBeCloseTo(6.5 / 7.5, 2)
  const dan = page.getByRole('group', { name: 'Map of your people' }).getByRole('button', { name: /^Dan Test, / })
  await expect(dan).toHaveClass(/sleep/)
  await expect(dan).not.toHaveClass(/faded/)
  expect(await dan.locator('circle.ball').evaluate((b) => parseFloat(getComputedStyle(b).strokeWidth))).toBeGreaterThan(1)
  expect(await page.getByRole('group', { name: 'Map of your people' }).getByRole('button', { name: /^Bea Test, / }).locator('circle.ball').evaluate((b) => parseFloat(getComputedStyle(b).strokeWidth))).toBe(0)
})

test('"More about them" is closed by default in the form and on the profile', async ({ page }) => {
  await start(page, { people: [person(1, 'Ana Test', { reach: ['Publishing'], influence: 4, introduce: ['A printer'], need: NEED, needDate: daysAgo(5) })] })
  await openPerson(page, 'Ana Test')
  const more = page.locator('details.more:not(.prepare)')
  await expect(more).not.toHaveAttribute('open')
  await expect(more.getByText(NEED)).toBeHidden()
  await page.getByText('More about Ana').click()
  await expect(more.getByText(NEED)).toBeVisible()
  await expect(page.getByText('This may be out of date.')).toBeHidden() // only 5 days old
  await button(page, 'Edit').click()
  await expect(page.locator('details.more:not(.prepare)')).not.toHaveAttribute('open')
  await expect(page.getByLabel('What they are working on')).toBeHidden()
  await page.getByText('More about them').click()
  await expect(page.getByLabel('What they are working on')).toHaveValue(NEED)
  await expect(page.getByLabel('Where they have connections')).toHaveValue('Publishing')

  // A new person: closed too, and the "working on" box carries the hint.
  await button(page, 'People').click()
  await button(page, 'Add a person').click()
  await expect(page.locator('details.more:not(.prepare)')).not.toHaveAttribute('open')
  await page.getByText('More about them').click()
  await expect(page.getByLabel('What they are working on')).toHaveAttribute('placeholder', /comfortable with this person reading/)
})

test('an old "working on" says it may be out of date, and Update it opens the form', async ({ page }) => {
  await start(page, { people: [person(1, 'Ana Test', { need: NEED, needDate: daysAgo(220) })] })
  await openPerson(page, 'Ana Test')
  await page.getByText('More about Ana').click()
  await expect(page.getByText('This may be out of date.')).toBeVisible()
  await button(page, 'Update it').click()
  await expect(page.getByLabel('Name', { exact: true })).toHaveValue('Ana Test')
  await page.getByText('More about them').click()
  await page.getByLabel('What they are working on').fill('Sewing a new zebra quilt')
  await button(page, 'Save').click()
  await page.getByText('More about Ana').click()
  await expect(page.locator('details.more:not(.prepare)').getByText('Sewing a new zebra quilt')).toBeVisible() // the profile is back, its "More about" open
  await expect(page.getByText('This may be out of date.')).toBeHidden() // new text, new date
  expect((await stored(page, 'Ana Test')).needDate).toBe(daysAgo(0))
})

test('reach suggestions show only when nobody has the skill, never dormant people', async ({ page }) => {
  const base = { skills: [skill(1, 'Event venues')], tasks: [task([1])] }
  const people = [person(1, 'Ana Test', { reach: ['Venue booking'] }), person(2, 'Bea Test', { introduce: ['Events team at the library'], circle: 'Beta' }), person(3, 'Cal Test', { reach: ['Venues'], lastContact: daysAgo(500) }), person(4, 'Dan Test', { reach: ['Art', 'Gardening'] })]
  await start(page, { ...base, people })
  await menu(page, 'Tasks'); await button(page, /Plan a book fair/).click()
  await expect(page.getByRole('heading', { name: 'They may know someone' })).toBeVisible()
  const list = page.locator('h3:has-text("They may know someone") ~ ul.people').first()
  await expect(list).toContainText('Ana TestTheir connections reach Venue booking')
  await expect(list).toContainText('Bea TestCould introduce you to Events team at the library')
  await expect(list).not.toContainText('Cal Test') // dormant
  await expect(list).not.toContainText('Dan Test')
  expect(await layoutProblems(page)).toEqual([])

  await start(page, { ...base, people, personSkills: [{ id: 1, personId: 4, skillId: 1, level: 3, example: '', confirmedByUser: true }] })
  await menu(page, 'Tasks'); await button(page, /Plan a book fair/).click()
  await expect(button(page, 'Ask Dan')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'They may know someone' })).toHaveCount(0)
})

test('the ask page shows what they are working on, but it is never in the message or sent to Claude', async ({ page }) => {
  const sent = await claude(page, { message: 'Hey [mark 1], quick one about the fair!' })
  await start(page, {
    people: [person(1, 'Ada Test', { need: NEED, needDate: daysAgo(3), reach: ['Quilting guild'], introduce: ['Guild chair'], notes: 'Private note' })],
    skills: [skill(1, 'Baking')], personSkills: [{ id: 1, personId: 1, skillId: 1, level: 3, example: '', confirmedByUser: true }], tasks: [task([1])],
  }, 'test-key')
  await menu(page, 'Tasks'); await button(page, /Plan a book fair/).click()
  await button(page, 'Ask Ada').click()
  const message = page.getByLabel('Your message')
  await expect(message).toHaveValue(/^Hi Ada,/)
  await expect(page.getByText(NEED)).toBeVisible()
  await expect(page.getByText('It is not put in your message.')).toBeVisible()
  expect(await message.inputValue()).not.toMatch(/zebra|quilt/i)
  for (const size of await page.getByLabel('How much to ask for').locator('option').evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value))) {
    page.once('dialog', (d) => d.accept())
    await page.getByLabel('How much to ask for').selectOption(size)
    expect(await message.inputValue()).not.toMatch(/zebra|quilt/i)
  }
  await button(page, 'Shorter').click()
  await expect(message).toHaveValue('Hey Ada, quick one about the fair!')
  expect(sent).toHaveLength(1)
  expect(sent[0]).toContain('book fair')
  expect(sent[0]).not.toMatch(/zebra|quilt|guild|Private note/i)
  expect(await layoutProblems(page)).toEqual([])
})

const guess = { time: 5, emotion: 5, trust: 4, help: 4 }
const answer = { projects: [{ name: 'Book fair', description: '', start: '', end: '', people: ['Ana Test', 'Bea Test', 'Old Test'].map((name) => ({ name, organisation: 'Fair crew', relationship: 'work', role: '', example: '', skills: [], contacts: [], closeness: guess })) }] }

test("Claude's closeness guess is saved only for new people whose box is ticked", async ({ page }) => {
  const sent = await claude(page, answer)
  await start(page, { people: [person(1, 'Old Test')] }, 'test-key')
  await button(page, 'Add a project').click()
  await page.getByLabel(/Tell it like you would tell a friend/).fill('Ana Test, Bea Test and Old Test ran the book fair.')
  await button(page, 'Read this project').click()
  await expect(page.getByLabel('Project name')).toHaveValue('Book fair')
  await openPeople(page)
  expect(sent).toHaveLength(1)
  const box = (name: string) => page.getByRole('group', { name }).getByRole('checkbox', { name: /Use Claude's guess/ })
  await expect(box('Ana Test')).not.toBeChecked() // off until the user says yes
  await expect(box('Ana Test')).toHaveAccessibleName(/Time together 5, How close you feel 5, Trust and sharing 4, Helping each other 4/)
  await expect(box('Old Test')).toHaveCount(0) // already on the map: their own ratings stay
  await box('Ana Test').check()
  expect(await layoutProblems(page)).toEqual([])
  await button(page, 'Save').click()
  await expect.poll(() => stored(page, 'Ana Test')).toMatchObject({ tieSides: guess, closeness: 4.5, tie: 'strong' })
  const bea = await stored(page, 'Bea Test')
  expect(bea.tie).toBe('weak')
  expect(bea).not.toHaveProperty('tieSides')
  expect(await stored(page, 'Old Test')).not.toHaveProperty('tieSides')
})

test('at 320 px: form, profile and ratings fit, tap targets are 44 px, no sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await start(page, { people: [person(1, 'Ana Test', { reach: ['Publishing', 'City library board', 'Local newspaper'], influence: 5, introduce: ['Editors at the newspaper'], need: NEED, needDate: daysAgo(220) })] })
  await openPerson(page, 'Ana Test')
  await page.getByText('More about Ana').click()
  expect(await layoutProblems(page)).toEqual([])
  await button(page, 'Edit').click()
  await page.getByText('More about them').click()
  expect(await layoutProblems(page)).toEqual([])
  for (const s of [...sides, 'Position and influence']) {
    const boxes = await page.getByRole('radiogroup', { name: s }).getByRole('radio').evaluateAll((r) => r.map((x) => x.getBoundingClientRect().top))
    expect(new Set(boxes.map(Math.round)).size, `${s}: all five on one line`).toBe(1)
  }
})

test('the rating rows work with the keyboard', async ({ page }) => {
  await start(page, { people: peers })
  await openPerson(page, 'Ana Test')
  await edit(page)
  await radio(page, 'Trust and sharing', 4).focus()
  await page.keyboard.press('Space')
  await expect(radio(page, 'Trust and sharing', 4)).toHaveAttribute('aria-checked', 'true')
  await radio(page, 'Trust and sharing', 1).focus()
  await page.keyboard.press('Enter')
  await expect(radio(page, 'Trust and sharing', 1)).toHaveAttribute('aria-checked', 'true')
  await expect(page.getByRole('radio', { checked: true, name: /^Trust and sharing/ })).toHaveCount(1)
  await expect(page.locator(':focus')).toHaveAccessibleName('Trust and sharing: 1 of 5') // focus stays where it was
})

// ARIA radio pattern: a radiogroup is one tab stop and arrow keys move the choice. Kept apart: it fails today (see report).
test('the rating rows follow the radio pattern: arrow keys move the choice, one tab stop per row', async ({ page }) => {
  await start(page, { people: peers })
  await openPerson(page, 'Ana Test')
  await edit(page)
  await radio(page, 'Helping each other', 2).focus()
  await page.keyboard.press('ArrowRight')
  await expect(radio(page, 'Helping each other', 3)).toHaveAttribute('aria-checked', 'true')
  await expect(radio(page, 'Helping each other', 3)).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.locator(':focus')).not.toHaveAccessibleName(/^Helping each other: /)
})
