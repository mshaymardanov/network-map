import { expect, test, type Page } from '@playwright/test'

// Stage 2.1: a task stays on the map. The sample people are made up.
test.use({ serviceWorkers: 'block' })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name })
const panel = (page: Page) => page.getByRole('region', { name: 'Who can help, on the map' })

async function sampleTask(page: Page) {
  await page.goto('')
  await button(page, 'Look around a sample network').click()
  await button(page, 'Get help with a task').click()
  await page.getByLabel('What do you need help with?').fill('Plan a book launch')
  await button(page, 'List the skills myself').click()
  for (const [i, s] of ['Budgeting', 'Venue hire', 'Beekeeping'].entries()) {
    if (i) await button(page, '+ Add a skill').click()
    await page.getByLabel('Skill', { exact: true }).nth(i).fill(s)
  }
  await button(page, 'See who can help').click()
  await expect(panel(page)).toBeVisible()
}

test('a saved task opens on the map: helpers light up with reasons, gaps show a route or say there is none', async ({ page }) => {
  await sampleTask(page)
  const p = panel(page)
  await expect(p.getByRole('heading', { name: 'Plan a book launch' })).toBeVisible()
  await expect(p.getByRole('heading', { name: 'Budgeting', exact: true })).toBeVisible()
  const rows = p.locator('.people li')
  await expect(rows.first()).toContainText(/Known for budgeting.*last in touch/)
  // The map dims everyone else; weaker matches are half bright.
  await expect.poll(() => page.locator('svg.map g.faded[data-id^="p"]').count()).toBeGreaterThan(30)
  expect(await page.locator('svg.map g[data-id^="p"]:not(.faded)').count()).toBeGreaterThan(3)
  expect(await page.locator('svg.map g.half[data-id^="p"]').count()).toBeGreaterThan(0)
  // Gaps: a route only with a recorded reason.
  await expect(p.getByText('Nobody has Venue hire')).toBeVisible()
  await expect(p.getByRole('button', { name: /Ask Sana.*Their connections reach Event venues/ })).toBeVisible()
  await expect(p.getByText('Nobody has Beekeeping')).toBeVisible()
  await expect(p.getByText('Nobody on your map has anything recorded that links them to this')).toBeVisible()
  // Everything in the panel can be tapped comfortably.
  for (const b of await p.getByRole('button').all()) {
    const box = (await b.boundingBox())!
    if (await b.isVisible()) expect(box.height, await b.innerText()).toBeGreaterThanOrEqual(43.9) // sub-pixel rounding
  }
  if ((page.viewportSize()?.width ?? 0) < 700) expect((await p.boundingBox())!.height).toBeLessThanOrEqual(page.viewportSize()!.height * .5)
})

test('one skill at a time, a person from the panel, Ask and back, the full list and back, then close', async ({ page }) => {
  await sampleTask(page)
  const p = panel(page)
  const lit = () => page.locator('svg.map g[data-id^="p"]:not(.faded)').count()
  const before = await lit()
  await button(page, /^Budgeting: 5 people/).click()
  await expect(button(page, /^Budgeting: 5 people/)).toHaveAttribute('aria-pressed', 'true')
  await expect(p.getByText('Nobody has Venue hire')).toHaveCount(0)
  await expect.poll(lit).toBeLessThan(before)
  await expect(p.locator('.people li')).toHaveCount(5) // one skill: all its people

  // A person opens on the map; closing them brings the task back.
  const name = (await p.locator('.people li strong').first().innerText()).trim()
  await p.locator('.people li > button').first().click()
  await expect(page.getByRole('region', { name })).toBeVisible()
  await page.getByRole('region', { name }).getByRole('button', { name: 'Close' }).click()
  await expect(panel(page)).toBeVisible()

  await p.getByRole('button', { name: /^Ask / }).first().click()
  await expect(page.getByLabel('Your message')).toBeVisible()
  await button(page, /Map$/).click()
  await expect(panel(page)).toBeVisible()

  await button(page, 'See the full list').click()
  await expect(page.getByRole('region', { name: 'Budgeting' })).toBeVisible()
  await button(page, 'Show on the map').click()
  await expect(panel(page)).toBeVisible()
  await button(page, 'Close the task').click()
  await expect(panel(page)).toHaveCount(0)
  await expect(button(page, 'Get help with a task')).toBeVisible()
  expect(await page.locator('svg.map g.faded').count()).toBe(0)
})

test('the panel works with the keyboard', async ({ page }) => {
  await sampleTask(page)
  const chip = button(page, /^Budgeting: 5 people/)
  await chip.focus(); await page.keyboard.press('Enter')
  await expect(chip).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Enter')
  await expect(chip).toHaveAttribute('aria-pressed', 'false')
})

test('a skill nobody has keeps the whole map in view, not only "You"', async ({ page }) => {
  await sampleTask(page)
  await button(page, /^Beekeeping: 0 people/).click()
  await page.waitForTimeout(1200)
  const { width, height } = page.viewportSize()!
  const inView = await page.locator('svg.map g[data-id^="p"]').evaluateAll((els, [w, h]) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.right > 0 && r.left < w && r.bottom > 0 && r.top < h }).length, [width, height])
  expect(inView).toBeGreaterThan(20)
})

test('with nobody on the map, the empty-map line does not show through the task', async ({ page }) => {
  await page.goto('')
  await button(page, 'Menu').click(); await button(page, 'Tasks').click()
  await button(page, 'Get help with a task').click()
  await page.getByLabel('What do you need help with?').fill('A cake')
  await button(page, 'List the skills myself').click()
  await page.getByLabel('Skill', { exact: true }).fill('Baking')
  await button(page, 'See who can help').click()
  await expect(panel(page).getByText('Nobody has Baking')).toBeVisible()
  const shown = page.locator('p.hint', { hasText: 'Your map will grow here' }) // otherwise kept only for screen readers
  await expect(shown).toHaveCount(0)
  await button(page, 'Close the task').click()
  await expect(shown).toBeVisible()
})

test('folding the list leaves a small bar, and every helper is in view above it', async ({ page }) => {
  await sampleTask(page)
  await button(page, 'Fold the list, to see the whole map').click()
  await expect(button(page, 'Show the list')).toHaveAttribute('aria-expanded', 'false')
  await expect(panel(page).getByRole('heading', { name: 'Budgeting', exact: true })).toHaveCount(0)
  const bar = (await panel(page).boundingBox())!
  expect(bar.height).toBeLessThan(140)
  await page.waitForTimeout(1500)
  const lit = await page.locator('svg.map g[data-id^="p"]:not(.faded)').evaluateAll((els, top) => els.map((e) => e.getBoundingClientRect()).filter((r) => r.bottom > top || r.top < 0 || r.left < 0 || r.right > innerWidth).length, bar.y)
  expect(lit).toBe(0)
  await button(page, 'Show the list').click()
  await expect(panel(page).getByRole('heading', { name: 'Budgeting', exact: true })).toBeVisible()
})

test('names of the people who can help stay on screen; the sample has someone at full brightness', async ({ page }) => {
  await sampleTask(page)
  await page.waitForTimeout(1500)
  const cut = await page.evaluate(() => [...document.querySelectorAll('svg.map text.name:not(.gone):not(.faded)')].map((t) => t.getBoundingClientRect()).filter((r) => r.width && r.right > 0 && r.left < innerWidth && (r.left < 0 || r.right > innerWidth)).length)
  expect(cut).toBe(0)
  await button(page, /^Budgeting: \d+ people/).click()
  await expect.poll(() => page.locator('svg.map g[data-id^="p"]:not(.faded):not(.half)').count()).toBeGreaterThan(0) // a strong match, full bright
})
